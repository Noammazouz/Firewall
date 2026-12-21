/* config.h - the agent's configuration, read from the environment.
 *
 * Nothing deployment-specific is compiled in (brief Task 5): the URL and the
 * user id are required, the interval and the lock file have defaults. Pure:
 * the environment lookup is injected, so tests use a table instead of
 * getenv().
 */
#ifndef FW_CONFIG_H
#define FW_CONFIG_H

#include <stdint.h>

#define FW_CONFIG_URL_MAX 2048          /* bytes, without the NUL */
#define FW_CONFIG_PATH_MAX 4096         /* bytes, without the NUL */

#define FW_CONFIG_POLL_DEFAULT 10u      /* seconds */
#define FW_CONFIG_POLL_MIN 1u
#define FW_CONFIG_POLL_MAX 3600u
#define FW_CONFIG_USER_ID_MIN 1u
#define FW_CONFIG_USER_ID_MAX 2147483647u   /* INT32_MAX: the DB column is int */
#define FW_CONFIG_LOCK_DEFAULT "/run/firewall-agent/agent.lock"

#define FW_ENV_API_URL "FIREWALL_API_URL"
#define FW_ENV_USER_ID "FIREWALL_USER_ID"
#define FW_ENV_POLL_INTERVAL "POLL_INTERVAL_SECONDS"
#define FW_ENV_LOCK_FILE "FIREWALL_LOCK_FILE"

struct fw_config {
	char     api_url[FW_CONFIG_URL_MAX + 1];
	uint32_t user_id;                           /* 1..INT32_MAX */
	unsigned poll_interval_s;                   /* 1..3600, default 10 (spec 06) */
	char     lock_file[FW_CONFIG_PATH_MAX + 1]; /* absolute path (spec 06) */
};

enum fw_config_result {
	FW_CONFIG_OK,
	FW_CONFIG_ERR_MISSING,   /* a required variable is unset or empty */
	FW_CONFIG_ERR_INVALID,   /* a variable is set but its value is not allowed */
};

/* Returns the variable's value, or NULL when it is not set. */
typedef const char *(*fw_getenv_fn)(const char *name);

/* Load and validate every variable. On FW_CONFIG_OK *out is filled and
 * *bad_name (if bad_name is not NULL) is NULL. On error *out is untouched
 * and *bad_name is the NAME of the offending variable - never its value,
 * so it is safe to log.
 */
enum fw_config_result fw_config_load(fw_getenv_fn get, struct fw_config *out,
				     const char **bad_name);

#endif /* FW_CONFIG_H */
