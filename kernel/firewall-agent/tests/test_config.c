/* Unit tests for src/config.c: environment -> struct fw_config.
 *
 * The environment is a table (fake_getenv), never the real one, so the
 * tests do not depend on the shell that runs `make test`.
 */
#include <stdlib.h>
#include <string.h>

#include "config.h"
#include "test_harness.h"

/* --- helpers (none of these start with "static void test_") ------------- */

#define POISON 0xA5
#define GOOD_URL "http://192.0.2.1:3000/api/firewall/rules"

/* One value per variable; NULL = not set. */
static const char *env_url;
static const char *env_user;
static const char *env_poll;
static const char *env_lock;

static const char *fake_getenv(const char *name)
{
	if (strcmp(name, "FIREWALL_API_URL") == 0)
		return env_url;
	if (strcmp(name, "FIREWALL_USER_ID") == 0)
		return env_user;
	if (strcmp(name, "POLL_INTERVAL_SECONDS") == 0)
		return env_poll;
	if (strcmp(name, "FIREWALL_LOCK_FILE") == 0)
		return env_lock;
	return NULL;
}

static void env_reset(void)
{
	env_url = GOOD_URL;
	env_user = "1";
	env_poll = NULL;
	env_lock = NULL;
}

/* Large (about 6 KiB): static, not on the stack. */
static struct fw_config cfg;
static struct fw_config poisoned;

static enum fw_config_result load(const char **bad)
{
	*bad = "not-written";
	return fw_config_load(fake_getenv, &cfg, bad);
}

/* Expect a failure naming `name`, with cfg left byte-identical (C7). */
static void expect_error(enum fw_config_result want, const char *name)
{
	const char *bad;
	enum fw_config_result res;

	memset(&cfg, POISON, sizeof(cfg));
	memset(&poisoned, POISON, sizeof(poisoned));
	res = load(&bad);
	ASSERT_EQ_INT(res, want);
	ASSERT_TRUE(bad != NULL && strcmp(bad, name) == 0);
	ASSERT_TRUE(memcmp(&cfg, &poisoned, sizeof(cfg)) == 0);
}

/* --- C1: all four set --------------------------------------------------- */

static void test_all_four_valid(void)
{
	const char *bad;

	env_reset();
	env_user = "2147483647";
	env_poll = "30";
	env_lock = "/tmp/fw-test.lock";
	memset(&cfg, POISON, sizeof(cfg));
	ASSERT_EQ_INT(load(&bad), FW_CONFIG_OK);
	ASSERT_TRUE(bad == NULL);
	ASSERT_TRUE(strcmp(cfg.api_url, GOOD_URL) == 0);
	ASSERT_EQ_INT(cfg.user_id, 2147483647);
	ASSERT_EQ_INT(cfg.poll_interval_s, 30);
	ASSERT_TRUE(strcmp(cfg.lock_file, "/tmp/fw-test.lock") == 0);

	/* https is accepted too. */
	env_url = "https://example.invalid/api/firewall/rules";
	ASSERT_EQ_INT(load(&bad), FW_CONFIG_OK);
	ASSERT_TRUE(strcmp(cfg.api_url, env_url) == 0);
}

/* --- C2: defaults ------------------------------------------------------- */

static void test_required_only_uses_defaults(void)
{
	const char *bad;

	env_reset();
	memset(&cfg, POISON, sizeof(cfg));
	ASSERT_EQ_INT(load(&bad), FW_CONFIG_OK);
	ASSERT_TRUE(bad == NULL);
	ASSERT_EQ_INT(cfg.user_id, 1);
	ASSERT_EQ_INT(cfg.poll_interval_s, 10);
	ASSERT_TRUE(strcmp(cfg.lock_file,
			   "/run/firewall-agent/agent.lock") == 0);
}

/* --- C3: URL ------------------------------------------------------------ */

static void test_url_errors(void)
{
	static const char *const bad_urls[] = {
		"",
		"ftp://x",
		"http://host/a b",
		"http://host/a\n",
		"http://host/a\t",
		"HTTP://host/",          /* scheme is matched exactly */
		"http:/host",
		"file:///etc/passwd",
	};
	size_t i;
	char *huge;

	env_reset();
	env_url = NULL;
	expect_error(FW_CONFIG_ERR_MISSING, "FIREWALL_API_URL");

	for (i = 0; i < sizeof(bad_urls) / sizeof(bad_urls[0]); i++) {
		env_reset();
		env_url = bad_urls[i];
		printf("  case %zu\n", i);
		expect_error(i == 0 ? FW_CONFIG_ERR_MISSING
				    : FW_CONFIG_ERR_INVALID,
			     "FIREWALL_API_URL");
	}

	/* 2049 bytes: one over the limit. */
	huge = malloc(FW_CONFIG_URL_MAX + 2);
	ASSERT_TRUE(huge != NULL);
	if (huge == NULL)
		return;
	memcpy(huge, "http://", 7);
	memset(huge + 7, 'a', FW_CONFIG_URL_MAX + 1 - 7);
	huge[FW_CONFIG_URL_MAX + 1] = '\0';
	env_reset();
	env_url = huge;
	expect_error(FW_CONFIG_ERR_INVALID, "FIREWALL_API_URL");

	/* Exactly 2048 bytes is accepted and copied whole. */
	huge[FW_CONFIG_URL_MAX] = '\0';
	{
		const char *bad;

		ASSERT_EQ_INT(load(&bad), FW_CONFIG_OK);
		ASSERT_EQ_INT(strlen(cfg.api_url), FW_CONFIG_URL_MAX);
	}
	free(huge);
}

/* --- C4: user id -------------------------------------------------------- */

static void test_user_id_errors(void)
{
	static const char *const bad_ids[] = {
		"0", "-1", "+5", " 5", "5 ", "2147483648", "abc",
		"\xD9\xA1",              /* U+0661 ARABIC-INDIC DIGIT ONE */
		"0x10", "1.0", "4294967297", "99999999999999999999999",
	};
	size_t i;

	for (i = 0; i < sizeof(bad_ids) / sizeof(bad_ids[0]); i++) {
		env_reset();
		env_user = bad_ids[i];
		printf("  case %zu\n", i);
		expect_error(FW_CONFIG_ERR_INVALID, "FIREWALL_USER_ID");
	}

	env_reset();
	env_user = NULL;
	expect_error(FW_CONFIG_ERR_MISSING, "FIREWALL_USER_ID");
	env_reset();
	env_user = "";
	expect_error(FW_CONFIG_ERR_MISSING, "FIREWALL_USER_ID");
}

/* --- C5: poll interval -------------------------------------------------- */

static void test_poll_interval_bounds(void)
{
	static const char *const bad_polls[] = {
		"0", "3601", "1.5", "", "-1", " 10", "10s",
	};
	const char *bad;
	size_t i;

	for (i = 0; i < sizeof(bad_polls) / sizeof(bad_polls[0]); i++) {
		env_reset();
		env_poll = bad_polls[i];
		printf("  case %zu\n", i);
		expect_error(FW_CONFIG_ERR_INVALID, "POLL_INTERVAL_SECONDS");
	}

	env_reset();
	env_poll = "1";
	ASSERT_EQ_INT(load(&bad), FW_CONFIG_OK);
	ASSERT_EQ_INT(cfg.poll_interval_s, 1);
	env_poll = "3600";
	ASSERT_EQ_INT(load(&bad), FW_CONFIG_OK);
	ASSERT_EQ_INT(cfg.poll_interval_s, 3600);
}

/* --- C6: lock file ------------------------------------------------------ */

static void test_lock_file_must_be_absolute(void)
{
	static const char *const bad_locks[] = {
		"agent.lock", "./agent.lock", "", "/run/a\nb",
	};
	size_t i;

	for (i = 0; i < sizeof(bad_locks) / sizeof(bad_locks[0]); i++) {
		env_reset();
		env_lock = bad_locks[i];
		printf("  case %zu\n", i);
		expect_error(FW_CONFIG_ERR_INVALID, "FIREWALL_LOCK_FILE");
	}
}

/* --- C7: *out untouched on every error ---------------------------------- */

static void test_out_untouched_on_error(void)
{
	/* expect_error() checks byte identity on every error above; this
	 * covers an error that happens after earlier variables were already
	 * accepted (URL, user id and interval valid, lock file bad), and a
	 * NULL getter.
	 */
	const char *bad = "not-written";

	env_reset();
	env_poll = "20";
	env_lock = "relative";
	expect_error(FW_CONFIG_ERR_INVALID, "FIREWALL_LOCK_FILE");

	memset(&cfg, POISON, sizeof(cfg));
	memset(&poisoned, POISON, sizeof(poisoned));
	ASSERT_EQ_INT(fw_config_load(NULL, &cfg, &bad), FW_CONFIG_ERR_INVALID);
	ASSERT_TRUE(memcmp(&cfg, &poisoned, sizeof(cfg)) == 0);
}

void run_config_tests(void)
{
	RUN_TEST(test_all_four_valid);
	RUN_TEST(test_required_only_uses_defaults);
	RUN_TEST(test_url_errors);
	RUN_TEST(test_user_id_errors);
	RUN_TEST(test_poll_interval_bounds);
	RUN_TEST(test_lock_file_must_be_absolute);
	RUN_TEST(test_out_untouched_on_error);
}
