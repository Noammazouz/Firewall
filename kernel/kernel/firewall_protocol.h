/* SPDX-License-Identifier: GPL-2.0 WITH Linux-syscall-note */
/*
 * firewall_protocol.h - Generic Netlink contract between the user-space
 * firewall-agent and firewall_module.ko.
 *
 * This is the ONLY file shared by both sides; both include it unchanged.
 * It therefore pulls in nothing but <linux/types.h> and uses the UAPI
 * integer types (__u8, __u16, __u32, __be32).
 *
 * A breaking change (renumbered enum, new meaning for a field) must bump
 * FIREWALL_GENL_VERSION; the kernel rejects a mismatched version.
 *
 * Byte order of every field:
 *   FIREWALL_ATTR_RULE_COUNT       __u32  host order
 *   FIREWALL_RULE_ATTR_ID          __u32  host order (logging only)
 *   FIREWALL_RULE_ATTR_TYPE        __u8   enum firewall_rule_type
 *   FIREWALL_RULE_ATTR_IPV4        __be32 network order
 *   FIREWALL_RULE_ATTR_PORT        __u16  host order
 *   FIREWALL_RULE_ATTR_DIRECTION   __u8   enum firewall_rule_direction
 */
#ifndef FIREWALL_PROTOCOL_H
#define FIREWALL_PROTOCOL_H

#include <linux/types.h>

#define FIREWALL_GENL_FAMILY_NAME	"FIREWALL"
#define FIREWALL_GENL_VERSION		2
#define FIREWALL_MAX_RULES		1024
#define FIREWALL_PORT_MIN		1
#define FIREWALL_PORT_MAX		65535

enum firewall_cmd {
	FIREWALL_CMD_UNSPEC,
	/* complete snapshot; kernel accepts all or keeps the old one */
	FIREWALL_CMD_REPLACE_RULES,
	__FIREWALL_CMD_MAX,
};
#define FIREWALL_CMD_MAX (__FIREWALL_CMD_MAX - 1)

enum firewall_attr {
	FIREWALL_ATTR_UNSPEC,
	/* __u32, mandatory, 0..FIREWALL_MAX_RULES; 0 = clear on purpose */
	FIREWALL_ATTR_RULE_COUNT,
	/* nested: FIREWALL_RULES_ATTR_RULE entries; absent iff count 0 */
	FIREWALL_ATTR_RULES,
	__FIREWALL_ATTR_MAX,
};
#define FIREWALL_ATTR_MAX (__FIREWALL_ATTR_MAX - 1)

enum firewall_rules_attr {
	FIREWALL_RULES_ATTR_UNSPEC,
	/* nested: one rule, FIREWALL_RULE_ATTR_* */
	FIREWALL_RULES_ATTR_RULE,
	__FIREWALL_RULES_ATTR_MAX,
};
#define FIREWALL_RULES_ATTR_MAX (__FIREWALL_RULES_ATTR_MAX - 1)

enum firewall_rule_attr {
	FIREWALL_RULE_ATTR_UNSPEC,
	/* __u32, database id, logging only */
	FIREWALL_RULE_ATTR_ID,
	/* __u8, enum firewall_rule_type */
	FIREWALL_RULE_ATTR_TYPE,
	/* __be32, network byte order; present iff type IP */
	FIREWALL_RULE_ATTR_IPV4,
	/* __u16, host order, FIREWALL_PORT_MIN..MAX; present iff type PORT */
	FIREWALL_RULE_ATTR_PORT,
	/* __u8, enum firewall_rule_direction; IP rules only; absent = ANY */
	FIREWALL_RULE_ATTR_DIRECTION,
	__FIREWALL_RULE_ATTR_MAX,
};
#define FIREWALL_RULE_ATTR_MAX (__FIREWALL_RULE_ATTR_MAX - 1)

enum firewall_rule_type {
	FIREWALL_RULE_TYPE_UNSPEC,
	/* blacklist: drop by direction (enum firewall_rule_direction) */
	FIREWALL_RULE_TYPE_IP,
	/* blacklist: drop TCP/UDP whose destination port matches */
	FIREWALL_RULE_TYPE_PORT,
	__FIREWALL_RULE_TYPE_MAX,
};
#define FIREWALL_RULE_TYPE_MAX (__FIREWALL_RULE_TYPE_MAX - 1)

enum firewall_rule_direction {
	FIREWALL_DIR_UNSPEC,	/* never valid on the wire */
	FIREWALL_DIR_ANY,	/* drop if source OR destination matches */
	FIREWALL_DIR_SRC,	/* drop if the source matches */
	FIREWALL_DIR_DST,	/* drop if the destination matches */
	__FIREWALL_DIR_MAX,
};
#define FIREWALL_DIR_MAX (__FIREWALL_DIR_MAX - 1)

#endif /* FIREWALL_PROTOCOL_H */
