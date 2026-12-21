/* log.h - the agent's only output channel for runtime messages.
 *
 * One line per call on stderr, "firewall-agent: <level>: <message>".
 * systemd/journald captures stderr and adds timestamps, so none are added
 * here. Callers log ids, counts and reason codes only - never a raw string
 * from the API and never the configured URL.
 */
#ifndef FW_LOG_H
#define FW_LOG_H

enum fw_log_level {
	FW_LOG_ERR,
	FW_LOG_WARN,
	FW_LOG_INFO,
};

void fw_log(enum fw_log_level level, const char *fmt, ...)
	__attribute__((format(printf, 2, 3)));

#endif /* FW_LOG_H */
