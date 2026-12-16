/* Pins the wire format of kernel/firewall_protocol.h. The numbers are the
 * contract: reordering an enum silently breaks a kernel built from an older
 * header, so any change here must be deliberate.
 */
#include <linux/genetlink.h>
#include <linux/types.h>

#include "firewall_protocol.h"
#include "test_harness.h"

static void test_family_name_fits(void)
{
	ASSERT_TRUE(sizeof(FIREWALL_GENL_FAMILY_NAME) <= GENL_NAMSIZ);
}

static void test_genl_version(void)
{
	ASSERT_EQ_INT(FIREWALL_GENL_VERSION, 2);
}

static void test_command_values(void)
{
	ASSERT_EQ_INT(FIREWALL_CMD_UNSPEC, 0);
	ASSERT_EQ_INT(FIREWALL_CMD_REPLACE_RULES, 1);
	ASSERT_EQ_INT(FIREWALL_CMD_MAX, FIREWALL_CMD_REPLACE_RULES);
}

static void test_top_level_attr_values(void)
{
	ASSERT_EQ_INT(FIREWALL_ATTR_UNSPEC, 0);
	ASSERT_EQ_INT(FIREWALL_ATTR_RULE_COUNT, 1);
	ASSERT_EQ_INT(FIREWALL_ATTR_RULES, 2);
	ASSERT_EQ_INT(FIREWALL_ATTR_MAX, FIREWALL_ATTR_RULES);
}

static void test_rule_attr_values(void)
{
	ASSERT_EQ_INT(FIREWALL_RULE_ATTR_UNSPEC, 0);
	ASSERT_EQ_INT(FIREWALL_RULE_ATTR_ID, 1);
	ASSERT_EQ_INT(FIREWALL_RULE_ATTR_TYPE, 2);
	ASSERT_EQ_INT(FIREWALL_RULE_ATTR_IPV4, 3);
	ASSERT_EQ_INT(FIREWALL_RULE_ATTR_PORT, 4);
	ASSERT_EQ_INT(FIREWALL_RULE_ATTR_DIRECTION, 5);
	ASSERT_EQ_INT(FIREWALL_RULE_ATTR_MAX, FIREWALL_RULE_ATTR_DIRECTION);

	ASSERT_EQ_INT(FIREWALL_RULES_ATTR_UNSPEC, 0);
	ASSERT_EQ_INT(FIREWALL_RULES_ATTR_RULE, 1);
	ASSERT_EQ_INT(FIREWALL_RULES_ATTR_MAX, FIREWALL_RULES_ATTR_RULE);
}

static void test_rule_type_values(void)
{
	ASSERT_EQ_INT(FIREWALL_RULE_TYPE_UNSPEC, 0);
	ASSERT_EQ_INT(FIREWALL_RULE_TYPE_IP, 1);
	ASSERT_EQ_INT(FIREWALL_RULE_TYPE_PORT, 2);
	ASSERT_EQ_INT(FIREWALL_RULE_TYPE_MAX, FIREWALL_RULE_TYPE_PORT);
}

static void test_rule_direction_values(void)
{
	ASSERT_EQ_INT(FIREWALL_DIR_UNSPEC, 0);
	ASSERT_EQ_INT(FIREWALL_DIR_ANY, 1);
	ASSERT_EQ_INT(FIREWALL_DIR_SRC, 2);
	ASSERT_EQ_INT(FIREWALL_DIR_DST, 3);
	ASSERT_EQ_INT(FIREWALL_DIR_MAX, FIREWALL_DIR_DST);
}

static void test_bounds(void)
{
	__u16 port = FIREWALL_PORT_MAX;

	ASSERT_EQ_INT(FIREWALL_MAX_RULES, 1024);
	ASSERT_EQ_INT(FIREWALL_PORT_MIN, 1);
	ASSERT_EQ_INT(FIREWALL_PORT_MAX, 65535);
	/* the max port survives a round trip through the wire type */
	ASSERT_EQ_INT(port, FIREWALL_PORT_MAX);
}

void run_protocol_tests(void)
{
	RUN_TEST(test_family_name_fits);
	RUN_TEST(test_genl_version);
	RUN_TEST(test_command_values);
	RUN_TEST(test_top_level_attr_values);
	RUN_TEST(test_rule_attr_values);
	RUN_TEST(test_rule_type_values);
	RUN_TEST(test_rule_direction_values);
	RUN_TEST(test_bounds);
}
