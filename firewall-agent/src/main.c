/* firewall-agent entry point.
 *
 *   --version  print the agent and protocol versions
 *   --once     one complete synchronization (brief Task 4): fetch the rules
 *              from the Node API, validate and convert them, send them to
 *              the kernel with REPLACE_RULES and wait for the ACK. Exit 0
 *              only when the kernel accepted the ruleset.
 *
 * Configuration comes from the environment (config.h). Polling, signals
 * and the lock file arrive in spec 06.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <curl/curl.h>
#include <netlink/errno.h>

#include "agent_version.h"
#include "config.h"
#include "firewall_protocol.h"
#include "http.h"
#include "log.h"
#include "netlink.h"
#include "rules.h"
#include "sync.h"

#define EXIT_SYNC_FAILED 1
#define EXIT_USAGE 2           /* also: invalid configuration */

/* State shared by the real fetch op and the log line after the sync. */
struct fw_main_ctx {
	const struct fw_config *cfg;
	long status;
	CURLcode curl_code;
};

static const char *fw_main_getenv(const char *name)
{
	return getenv(name);
}

static int fw_main_fetch(void *ctx, struct fw_buf *out)
{
	struct fw_main_ctx *c = ctx;

	return (int)fw_http_get(c->cfg, out, &c->status, &c->curl_code);
}

/* A fresh socket per sync, so a module reload between syncs (new family
 * id) is picked up by the next one (spec 06 relies on this).
 */
static int fw_main_send(void *ctx, const struct fw_ruleset *rs)
{
	struct fw_nl *nl = NULL;
	int err;

	(void)ctx;
	err = fw_nl_open(&nl);
	if (err != 0)
		return err;
	err = fw_nl_replace(nl, rs);
	fw_nl_close(nl);
	return err;
}

static const char *fw_main_send_reason(int err)
{
	/* The family is missing only when firewall_module is not loaded. */
	if (err == -NLE_OBJ_NOTFOUND)
		return "module not loaded";
	return fw_nl_strerror(err);
}

/* Exactly one result line per sync. Never the URL, never API strings. */
static void fw_main_log_report(const struct fw_sync_report *r,
			       const struct fw_main_ctx *c)
{
	switch (r->stage) {
	case FW_SYNC_OK:
		fw_log(FW_LOG_INFO,
		       "sync ok: sent=%zu skipped_inactive=%zu skipped_domain=%zu skipped_whitelist=%zu",
		       r->sent, r->stats.skipped_inactive,
		       r->stats.skipped_domain, r->stats.skipped_whitelist);
		return;
	case FW_SYNC_ERR_FETCH:
		fw_log(FW_LOG_ERR,
		       "sync failed: stage=fetch reason=%s status=%ld (%s)",
		       fw_http_result_str((enum fw_http_result)r->detail),
		       c->status, curl_easy_strerror(c->curl_code));
		return;
	case FW_SYNC_ERR_PARSE:
		fw_log(FW_LOG_ERR,
		       "sync failed: stage=parse reason=%s index=%zu",
		       fw_parse_result_str((enum fw_parse_result)r->detail),
		       r->bad_index);
		return;
	case FW_SYNC_ERR_SEND:
		fw_log(FW_LOG_ERR, "sync failed: stage=send reason=%s",
		       fw_main_send_reason(r->detail));
		return;
	}
	fw_log(FW_LOG_ERR, "sync failed: stage=unknown");
}

static int fw_main_once(void)
{
	struct fw_config cfg;
	struct fw_main_ctx ctx;
	struct fw_sync_ops ops;
	struct fw_sync_report report;
	const char *bad_name = NULL;
	enum fw_config_result cres;
	CURLcode gres;

	cres = fw_config_load(fw_main_getenv, &cfg, &bad_name);
	if (cres != FW_CONFIG_OK) {
		/* The variable's name only: its value may be a secret. */
		fw_log(FW_LOG_ERR, "config: %s %s",
		       bad_name != NULL ? bad_name : "(unknown)",
		       cres == FW_CONFIG_ERR_MISSING ? "is not set"
						     : "is invalid");
		return EXIT_USAGE;
	}

	gres = curl_global_init(CURL_GLOBAL_DEFAULT);
	if (gres != CURLE_OK) {
		fw_log(FW_LOG_ERR, "libcurl init failed (%s)",
		       curl_easy_strerror(gres));
		return EXIT_SYNC_FAILED;
	}

	ctx.cfg = &cfg;
	ctx.status = 0;
	ctx.curl_code = CURLE_OK;
	ops.fetch = fw_main_fetch;
	ops.send = fw_main_send;
	ops.ctx = &ctx;

	(void)fw_sync_once(&ops, &report);
	fw_main_log_report(&report, &ctx);

	curl_global_cleanup();
	return report.stage == FW_SYNC_OK ? 0 : EXIT_SYNC_FAILED;
}

int main(int argc, char **argv)
{
	if (argc == 2 && strcmp(argv[1], "--version") == 0) {
		printf("firewall-agent %s (protocol %d)\n",
		       FIREWALL_AGENT_VERSION, FIREWALL_GENL_VERSION);
		return 0;
	}
	if (argc == 2 && strcmp(argv[1], "--once") == 0)
		return fw_main_once();

	fprintf(stderr, "usage: %s --version | --once\n",
		argc > 0 ? argv[0] : "firewall-agent");
	return EXIT_USAGE;
}
