/* log.c - see log.h. */
#include "log.h"

#include <stdarg.h>
#include <stdio.h>

/* Longer messages are truncated; every message the agent writes is short. */
#define FW_LOG_LINE_MAX 1024

static const char *fw_log_level_str(enum fw_log_level level)
{
	switch (level) {
	case FW_LOG_ERR:
		return "error";
	case FW_LOG_WARN:
		return "warning";
	case FW_LOG_INFO:
		return "info";
	}
	return "unknown";
}

void fw_log(enum fw_log_level level, const char *fmt, ...)
{
	char line[FW_LOG_LINE_MAX];
	va_list ap;

	/* Format first, then write once, so one call is one line even if
	 * another writer shares stderr.
	 */
	va_start(ap, fmt);
	(void)vsnprintf(line, sizeof(line), fmt, ap);
	va_end(ap);

	(void)fprintf(stderr, "firewall-agent: %s: %s\n",
		      fw_log_level_str(level), line);
}
