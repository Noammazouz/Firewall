/* netlink.c - Generic Netlink client for FIREWALL_CMD_REPLACE_RULES.
 *
 * Uses libnl-3 / libnl-genl-3 for the socket, the family lookup, message
 * building and ACK handling; nothing here encodes netlink by hand. No
 * logging: every failure is returned as -NLE_*.
 */
#include "netlink.h"

#include <limits.h>
#include <stdint.h>
#include <stdlib.h>

#include <linux/genetlink.h>
#include <linux/netlink.h>

#include <netlink/attr.h>
#include <netlink/errno.h>
#include <netlink/genl/ctrl.h>
#include <netlink/genl/genl.h>
#include <netlink/msg.h>
#include <netlink/netlink.h>
#include <netlink/socket.h>

#include "firewall_protocol.h"

/* Socket buffers hold this many worst-case messages. The send buffer must
 * fit one REPLACE_RULES (the kernel refuses a message larger than
 * sk_sndbuf - 32), and the receive buffer must fit the kernel's error
 * reply, which echoes the whole request after a struct nlmsgerr and may add
 * extended-ACK attributes. Twice the request covers both with room to spare.
 */
#define FW_NL_SOCKBUF_MESSAGES 2u

struct fw_nl {
	struct nl_sock *sock;
	int family_id;
};

/* Round up to the 4-byte netlink attribute alignment. */
static size_t fw_nla_align(size_t len)
{
	const size_t a = (size_t)NLA_ALIGNTO;

	return (len + a - 1u) / a * a;
}

/* Bytes one attribute with this payload occupies (header + padding).
 * The header is sizeof(struct nlattr), 4 bytes and already 4-aligned, so it
 * equals the uapi attribute header length. That uapi macro is not used: it
 * expands ~(NLA_ALIGNTO - 1) with a signed NLA_ALIGNTO, an int -4 that
 * -Wsign-conversion rejects when it becomes a size_t.
 */
static size_t fw_nla_total(size_t payload)
{
	return fw_nla_align(sizeof(struct nlattr) + payload);
}

size_t fw_nl_replace_size(size_t n_rules)
{
	/* One rule entry, worst case = an IP rule: a nest holding ID (u32),
	 * TYPE (u8), IPV4 (u32) and DIRECTION (u8), each padded to 8 bytes
	 * (4 header + 4 payload/padding). A PORT rule (ID + TYPE + PORT, no
	 * direction) is smaller. Nest header 4 + 4 * 8 = 36 bytes.
	 */
	const size_t rule = fw_nla_total(fw_nla_total(sizeof(uint32_t)) +
					 fw_nla_total(sizeof(uint8_t)) +
					 fw_nla_total(sizeof(uint32_t)) +
					 fw_nla_total(sizeof(uint8_t)));
	const size_t payload = (size_t)GENL_HDRLEN +
			       fw_nla_total(sizeof(uint32_t)) +   /* RULE_COUNT */
			       fw_nla_total(n_rules * rule);      /* RULES */

	return (size_t)NLMSG_HDRLEN + fw_nla_align(payload);
}

/* One FIREWALL_RULES_ATTR_RULE nest. */
static int fw_nl_put_rule(struct nl_msg *msg, const struct fw_rule *r)
{
	struct nlattr *nest;
	int err;

	/* Check before writing anything for this rule. A zeroed fw_rule from a
	 * caller that forgot the field must not become a kernel -EINVAL or,
	 * worse, silently "any"; the caller's fail: path frees the message, so
	 * no partial message is sent.
	 */
	if (r->type == FIREWALL_RULE_TYPE_IP &&
	    r->direction != FIREWALL_DIR_ANY &&
	    r->direction != FIREWALL_DIR_SRC &&
	    r->direction != FIREWALL_DIR_DST)
		return -NLE_INVAL;

	nest = nla_nest_start(msg, FIREWALL_RULES_ATTR_RULE);
	if (!nest)
		return -NLE_NOMEM;

	err = nla_put_u32(msg, FIREWALL_RULE_ATTR_ID, r->id);
	if (err < 0)
		return err;
	err = nla_put_u8(msg, FIREWALL_RULE_ATTR_TYPE, r->type);
	if (err < 0)
		return err;

	if (r->type == FIREWALL_RULE_TYPE_IP) {
		/* ipv4_be is already in network order. nla_put_u32 memcpy()s
		 * the value's in-memory bytes without any byte swap, so the
		 * kernel's nla_get_be32 reads the same four bytes back.
		 */
		err = nla_put_u32(msg, FIREWALL_RULE_ATTR_IPV4, r->ipv4_be);
		if (err < 0)
			return err;
		err = nla_put_u8(msg, FIREWALL_RULE_ATTR_DIRECTION,
				 r->direction);
	} else if (r->type == FIREWALL_RULE_TYPE_PORT) {
		err = nla_put_u16(msg, FIREWALL_RULE_ATTR_PORT, r->port);
	} else {
		return -NLE_INVAL;
	}
	if (err < 0)
		return err;

	return nla_nest_end(msg, nest);
}

int fw_nl_build_replace(const struct fw_ruleset *rs, int family_id,
			struct nl_msg **out)
{
	struct nl_msg *msg;
	struct nlattr *list;
	size_t i;
	int err;

	if (!rs || !out)
		return -NLE_INVAL;
	if (rs->count > FIREWALL_MAX_RULES)
		return -NLE_RANGE;

	/* Sized for the worst case so a full ruleset always fits. */
	msg = nlmsg_alloc_size(fw_nl_replace_size(FIREWALL_MAX_RULES));
	if (!msg)
		return -NLE_NOMEM;

	if (!genlmsg_put(msg, NL_AUTO_PORT, NL_AUTO_SEQ, family_id, 0, 0,
			 FIREWALL_CMD_REPLACE_RULES, FIREWALL_GENL_VERSION)) {
		err = -NLE_NOMEM;
		goto fail;
	}

	/* Mandatory, even for zero: an empty ruleset is explicit. */
	err = nla_put_u32(msg, FIREWALL_ATTR_RULE_COUNT, (uint32_t)rs->count);
	if (err < 0)
		goto fail;

	if (rs->count > 0) {
		list = nla_nest_start(msg, FIREWALL_ATTR_RULES);
		if (!list) {
			err = -NLE_NOMEM;
			goto fail;
		}
		for (i = 0; i < rs->count; i++) {
			err = fw_nl_put_rule(msg, &rs->rules[i]);
			if (err < 0)
				goto fail;
		}
		err = nla_nest_end(msg, list);
		if (err < 0)
			goto fail;
	}

	*out = msg;
	return 0;

fail:
	nlmsg_free(msg);
	return err;
}

static int fw_nl_sockbuf_size(void)
{
	size_t want = FW_NL_SOCKBUF_MESSAGES *
		      fw_nl_replace_size(FIREWALL_MAX_RULES);

	return want > (size_t)INT_MAX ? INT_MAX : (int)want;
}

int fw_nl_open(struct fw_nl **out)
{
	struct fw_nl *nl;
	int err, id, buf;

	if (!out)
		return -NLE_INVAL;

	nl = calloc(1, sizeof(*nl));
	if (!nl)
		return -NLE_NOMEM;

	nl->sock = nl_socket_alloc();
	if (!nl->sock) {
		free(nl);
		return -NLE_NOMEM;
	}

	err = genl_connect(nl->sock);
	if (err < 0)
		goto fail;

	/* Needs a connected socket (libnl returns -NLE_BAD_SOCK otherwise). */
	buf = fw_nl_sockbuf_size();
	err = nl_socket_set_buffer_size(nl->sock, buf, buf);
	if (err < 0)
		goto fail;

	/* -NLE_OBJ_NOTFOUND when the family is not registered. */
	id = genl_ctrl_resolve(nl->sock, FIREWALL_GENL_FAMILY_NAME);
	if (id < 0) {
		err = id;
		goto fail;
	}
	nl->family_id = id;

	*out = nl;
	return 0;

fail:
	nl_socket_free(nl->sock);
	free(nl);
	return err;
}

int fw_nl_replace(struct fw_nl *nl, const struct fw_ruleset *rs)
{
	struct nl_msg *msg;
	int err;

	if (!nl || !rs)
		return -NLE_INVAL;

	err = fw_nl_build_replace(rs, nl->family_id, &msg);
	if (err < 0)
		return err;

	/* Sets NLM_F_REQUEST | NLM_F_ACK, sends, frees msg on every path and
	 * waits: 0 on the ACK, -NLE_* translated from the kernel's -errno.
	 */
	return nl_send_sync(nl->sock, msg);
}

void fw_nl_close(struct fw_nl *nl)
{
	if (!nl)
		return;
	nl_socket_free(nl->sock);
	free(nl);
}

const char *fw_nl_strerror(int err)
{
	/* nl_geterror() takes abs() and maps anything out of range to
	 * "Unspecific failure"; it never returns NULL.
	 */
	return nl_geterror(err);
}
