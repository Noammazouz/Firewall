/* netlink.h - the agent's Generic Netlink client: send one complete ruleset
 * to firewall_module.ko with FIREWALL_CMD_REPLACE_RULES and wait for the
 * kernel's answer.
 *
 * Every function returns 0 on success or a negative libnl error code
 * (-NLE_*). Nothing here logs; the caller decides what to print, using
 * fw_nl_strerror().
 *
 * A kernel rejection arrives in the ACK as -errno and libnl translates it
 * (nl_syserr2nlerr): EPERM -> NLE_PERM, EINVAL -> NLE_INVAL,
 * ERANGE -> NLE_RANGE, ENOMEM -> NLE_NOMEM, anything else -> NLE_FAILURE.
 */
#ifndef FW_NETLINK_H
#define FW_NETLINK_H

#include <stddef.h>

#include <netlink/msg.h>

#include "rules.h"

/* Opaque: the netlink socket and the resolved family id. */
struct fw_nl;

/* Allocate a socket, connect it to NETLINK_GENERIC and resolve the
 * "FIREWALL" family. If the module is not loaded the family does not exist
 * and this returns -NLE_OBJ_NOTFOUND ("module not loaded" for the caller).
 * On failure *out is untouched and nothing is leaked.
 */
int fw_nl_open(struct fw_nl **out);

/* Build REPLACE_RULES for rs, send it with an ACK request and wait for the
 * ACK or the kernel's error. On any error the kernel keeps its old rules.
 */
int fw_nl_replace(struct fw_nl *nl, const struct fw_ruleset *rs);

/* Free the socket and the handle. NULL-safe. */
void fw_nl_close(struct fw_nl *nl);

/* Text for a return value of this module (0 or -NLE_*). Never NULL. */
const char *fw_nl_strerror(int err);

/* Pure message builder (no socket), unit-tested. On success *out is a new
 * message the caller owns (nlmsg_free, or hand it to nl_send_sync). On
 * failure *out is untouched. rs->count > FIREWALL_MAX_RULES -> -NLE_RANGE.
 */
int fw_nl_build_replace(const struct fw_ruleset *rs, int family_id,
			struct nl_msg **out);

/* Bytes a REPLACE_RULES message with n_rules rules occupies, netlink header
 * included. n_rules is a rule count (at most a few over FIREWALL_MAX_RULES).
 */
size_t fw_nl_replace_size(size_t n_rules);

#endif /* FW_NETLINK_H */
