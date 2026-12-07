/* firewall-agent entry point.
 *
 *   (no arguments)  daemon mode (brief Tasks 5, 6): sync immediately, then
 *                   every POLL_INTERVAL_SECONDS until SIGTERM/SIGINT. A
 *                   failed poll is logged and retried on the next one; it
 *                   never touches the kernel's rules. A lock file keeps a
 *                   second copy from starting (brief Task 7).
 *   --once          one complete synchronization (brief Task 4): fetch the
 *                   rules from the Node API, validate and convert them, send
 *                   them to the kernel with REPLACE_RULES and wait for the
 *                   ACK. Exit 0 only when the kernel accepted the ruleset.
 *   --version       print the agent and protocol versions
 *
 * Configuration comes from the environment (config.h). The process stays in
 * the foreground: systemd supervises it (spec 07), so there is no fork and
 * no PID file.
 */
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <time.h>
#include <unistd.h>

#include <curl/curl.h>
#include <netlink/errno.h>

#include "agent.h"
#include "agent_version.h"
#include "config.h"
#include "firewall_protocol.h"
#include "http.h"
#include "log.h"
#include "netlink.h"
#include "rules.h"
#include "sync.h"

#define EXIT_SYNC_FAILED 1     /* --once: the sync did not complete */
#define EXIT_ERROR 1           /* daemon: lock file or libcurl setup failed */
#define EXIT_USAGE 2           /* also: invalid configuration */
#define EXIT_ALREADY_RUNNING 3 /* daemon: another copy holds the lock */

#define FW_LOCK_FILE_MODE 0600

/* Set by the SIGTERM/SIGINT handler, read by the loop. */
static volatile sig_atomic_t stop_requested;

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

	/* Reset per poll so a log line never shows the previous poll's
	 * status or curl text.
	 */
	c->status = 0;
	c->curl_code = CURLE_OK;
	return (int)fw_http_get(c->cfg, out, &c->status, &c->curl_code);
}

/* A fresh socket per sync, so a module reload between syncs (new family
 * id) is picked up by the next one.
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

/* Exactly one result line per sync. Never the URL, never API strings.
 * st == NULL (--once): no failure counter on the line.
 */
static void fw_main_log_report(const struct fw_sync_report *r,
			       const struct fw_main_ctx *c,
			       const struct fw_agent_state *st)
{
	char tail[64] = "";

	if (st != NULL)
		(void)snprintf(tail, sizeof(tail), " consecutive_failures=%lu",
			       st->consecutive_failures);

	switch (r->stage) {
	case FW_SYNC_OK:
		fw_log(FW_LOG_INFO,
		       "sync ok: sent=%zu skipped_inactive=%zu skipped_domain=%zu skipped_whitelist=%zu",
		       r->sent, r->stats.skipped_inactive,
		       r->stats.skipped_domain, r->stats.skipped_whitelist);
		return;
	case FW_SYNC_ERR_FETCH:
		fw_log(FW_LOG_ERR,
		       "sync failed: stage=fetch reason=%s status=%ld (%s)%s",
		       fw_http_result_str((enum fw_http_result)r->detail),
		       c->status, curl_easy_strerror(c->curl_code), tail);
		return;
	case FW_SYNC_ERR_PARSE:
		fw_log(FW_LOG_ERR,
		       "sync failed: stage=parse reason=%s index=%zu%s",
		       fw_parse_result_str((enum fw_parse_result)r->detail),
		       r->bad_index, tail);
		return;
	case FW_SYNC_ERR_SEND:
		fw_log(FW_LOG_ERR, "sync failed: stage=send reason=%s%s",
		       fw_main_send_reason(r->detail), tail);
		return;
	}
	fw_log(FW_LOG_ERR, "sync failed: stage=unknown%s", tail);
}

/* Daemon log for one poll. A success after a success is logged too, at
 * info level: one line per interval (10 s by default) is an acceptable
 * journald rate and shows the agent is alive.
 */
static void fw_main_log_poll(const struct fw_agent_state *st,
			     const struct fw_sync_report *r,
			     const struct fw_main_ctx *c)
{
	if (r->stage == FW_SYNC_OK && st->recovered_after > 0)
		fw_log(FW_LOG_INFO, "sync recovered after %lu failed poll(s)",
		       st->recovered_after);
	fw_main_log_report(r, c, st);
}

/* Load the configuration; log the offending variable's name on error. */
static int fw_main_config(struct fw_config *cfg)
{
	const char *bad_name = NULL;
	enum fw_config_result cres;

	cres = fw_config_load(fw_main_getenv, cfg, &bad_name);
	if (cres == FW_CONFIG_OK)
		return 0;
	/* The variable's name only: its value may be a secret. */
	fw_log(FW_LOG_ERR, "config: %s %s",
	       bad_name != NULL ? bad_name : "(unknown)",
	       cres == FW_CONFIG_ERR_MISSING ? "is not set" : "is invalid");
	return -1;
}

static int fw_main_curl_init(void)
{
	CURLcode gres = curl_global_init(CURL_GLOBAL_DEFAULT);

	if (gres != CURLE_OK) {
		fw_log(FW_LOG_ERR, "libcurl init failed (%s)",
		       curl_easy_strerror(gres));
		return -1;
	}
	return 0;
}

static void fw_main_ops_init(struct fw_sync_ops *ops, struct fw_main_ctx *ctx,
			     const struct fw_config *cfg)
{
	ctx->cfg = cfg;
	ctx->status = 0;
	ctx->curl_code = CURLE_OK;
	ops->fetch = fw_main_fetch;
	ops->send = fw_main_send;
	ops->ctx = ctx;
}

static int fw_main_once(void)
{
	struct fw_config cfg;
	struct fw_main_ctx ctx;
	struct fw_sync_ops ops;
	struct fw_sync_report report;

	if (fw_main_config(&cfg) != 0)
		return EXIT_USAGE;
	if (fw_main_curl_init() != 0)
		return EXIT_SYNC_FAILED;

	fw_main_ops_init(&ops, &ctx, &cfg);
	(void)fw_sync_once(&ops, &report);
	fw_main_log_report(&report, &ctx, NULL);

	curl_global_cleanup();
	return report.stage == FW_SYNC_OK ? 0 : EXIT_SYNC_FAILED;
}

/* errno's symbolic name for the lock-file error line; strerror() gives the
 * text next to it.
 */
static const char *fw_main_errno_name(int e)
{
	switch (e) {
	case EACCES:       return "EACCES";
	case EPERM:        return "EPERM";
	case ENOENT:       return "ENOENT";
	case ENOTDIR:      return "ENOTDIR";
	case EISDIR:       return "EISDIR";
	case EROFS:        return "EROFS";
	case ELOOP:        return "ELOOP";
	case ENAMETOOLONG: return "ENAMETOOLONG";
	case ENOSPC:       return "ENOSPC";
	case EMFILE:       return "EMFILE";
	case ENFILE:       return "ENFILE";
	case ENOLCK:       return "ENOLCK";
	case ENOMEM:       return "ENOMEM";
	case EINTR:        return "EINTR";
	case EINVAL:       return "EINVAL";
	case EBADF:        return "EBADF";
	}
	return "EUNKNOWN";
}

/* Single instance (brief Task 7). On success *fd_out holds the locked fd:
 * it must stay open while the agent runs. The kernel drops the lock when
 * the process exits for any reason, kill -9 included, so a stale lock file
 * never blocks a restart. The directory is not created here (systemd's
 * RuntimeDirectory= does that; manual runs set FIREWALL_LOCK_FILE).
 * Returns 0, EXIT_ALREADY_RUNNING or EXIT_ERROR.
 */
static int fw_main_lock(const char *path, int *fd_out)
{
	int fd;
	int e;

	/* O_CLOEXEC: no child process may inherit (and so hold) the lock. */
	fd = open(path, O_RDWR | O_CREAT | O_CLOEXEC, FW_LOCK_FILE_MODE);
	if (fd < 0) {
		e = errno;
		fw_log(FW_LOG_ERR, "lock file: open failed: %s (%s)",
		       fw_main_errno_name(e), strerror(e));
		return EXIT_ERROR;
	}
	if (flock(fd, LOCK_EX | LOCK_NB) != 0) {
		e = errno;
		(void)close(fd);
		/* Linux defines EWOULDBLOCK as EAGAIN; one test covers both. */
		if (e == EWOULDBLOCK) {
			fw_log(FW_LOG_ERR,
			       "another firewall-agent is already running");
			return EXIT_ALREADY_RUNNING;
		}
		fw_log(FW_LOG_ERR, "lock file: flock failed: %s (%s)",
		       fw_main_errno_name(e), strerror(e));
		return EXIT_ERROR;
	}
	*fd_out = fd;
	return 0;
}

/* Async-signal-safe: it only assigns the flag. */
static void fw_main_on_signal(int signo)
{
	(void)signo;
	stop_requested = 1;
}

static int fw_main_signals(void)
{
	struct sigaction sa;

	/* sa_flags = 0: no automatic restart, so a signal interrupts the
	 * sleep (nanosleep returns EINTR) and the loop sees stop_requested.
	 */
	memset(&sa, 0, sizeof(sa));
	sa.sa_handler = fw_main_on_signal;
	sa.sa_flags = 0;
	if (sigemptyset(&sa.sa_mask) != 0)
		return -1;
	if (sigaction(SIGTERM, &sa, NULL) != 0)
		return -1;
	if (sigaction(SIGINT, &sa, NULL) != 0)
		return -1;

	/* A closed peer socket must give EPIPE, not kill the agent. */
	sa.sa_handler = SIG_IGN;
	if (sigaction(SIGPIPE, &sa, NULL) != 0)
		return -1;
	return 0;
}

/* Sleep the poll interval. A signal ends it early only when it asked us to
 * stop; any other interruption resumes with the time remaining. A signal
 * that lands between the loop's flag check and nanosleep() is noticed at
 * the end of this sleep at the latest (one interval).
 */
static void fw_main_sleep(unsigned int seconds)
{
	struct timespec req;
	struct timespec rem;

	req.tv_sec = (time_t)seconds;
	req.tv_nsec = 0;
	while (nanosleep(&req, &rem) != 0) {
		if (errno != EINTR || stop_requested)
			return;
		req = rem;
	}
}

static int fw_main_daemon(void)
{
	struct fw_config cfg;
	struct fw_main_ctx ctx;
	struct fw_sync_ops ops;
	struct fw_sync_report report;
	struct fw_agent_state st;
	int lock_fd = -1;
	int rc;

	/* 1. Configuration. */
	if (fw_main_config(&cfg) != 0)
		return EXIT_USAGE;

	/* 2. Single instance. */
	rc = fw_main_lock(cfg.lock_file, &lock_fd);
	if (rc != 0)
		return rc;

	/* 3. Signals. */
	if (fw_main_signals() != 0) {
		fw_log(FW_LOG_ERR, "signal setup failed: %s",
		       fw_main_errno_name(errno));
		(void)close(lock_fd);
		return EXIT_ERROR;
	}

	/* 4. libcurl once, then the loop. The first poll runs immediately. */
	if (fw_main_curl_init() != 0) {
		(void)close(lock_fd);
		return EXIT_ERROR;
	}

	fw_main_ops_init(&ops, &ctx, &cfg);
	fw_agent_init(&st);
	fw_log(FW_LOG_INFO, "started: poll_interval=%us", cfg.poll_interval_s);

	while (!stop_requested) {
		(void)fw_agent_poll(&st, &ops, &report);
		fw_main_log_poll(&st, &report, &ctx);
		if (stop_requested)
			break;
		fw_main_sleep(cfg.poll_interval_s);
	}

	/* 5. Stop. The kernel keeps the last ruleset it ACKed. */
	fw_log(FW_LOG_INFO, "stopping (signal)");
	curl_global_cleanup();
	(void)close(lock_fd);       /* releases the lock; exit would too */
	return 0;
}

static void fw_main_usage(const char *prog)
{
	fprintf(stderr, "usage: %s [--once | --version]\n", prog);
}

int main(int argc, char **argv)
{
	if (argc == 1)
		return fw_main_daemon();
	if (argc == 2 && strcmp(argv[1], "--version") == 0) {
		printf("firewall-agent %s (protocol %d)\n",
		       FIREWALL_AGENT_VERSION, FIREWALL_GENL_VERSION);
		return 0;
	}
	if (argc == 2 && strcmp(argv[1], "--once") == 0)
		return fw_main_once();

	fw_main_usage(argc > 0 ? argv[0] : "firewall-agent");
	return EXIT_USAGE;
}
