/* http.h - fetch the rules endpoint with libcurl.
 *
 * One GET to cfg->api_url with "X-User-Id: <cfg->user_id>". Only HTTP 200
 * is success; redirects are not followed; the body is capped. Nothing here
 * logs (the caller does, and never logs the URL). curl_global_init() is the
 * caller's job (main.c).
 */
#ifndef FW_HTTP_H
#define FW_HTTP_H

#include <stddef.h>

#include <curl/curl.h>

#include "config.h"

/* Largest response body accepted; a bigger one aborts the transfer. */
#define FW_HTTP_MAX_BODY (1024u * 1024u)

/* Heap buffer. On success data is NUL-terminated after len bytes (the NUL
 * is not counted in len). Free with fw_buf_free().
 */
struct fw_buf {
	char *data;
	size_t len;
};

enum fw_http_result {
	FW_HTTP_OK = 0,
	FW_HTTP_ERR_TRANSPORT,   /* refused, timeout, DNS, TLS, bad option */
	FW_HTTP_ERR_STATUS,      /* a response arrived but its status is not 200 */
	FW_HTTP_ERR_TOO_LARGE,   /* body over FW_HTTP_MAX_BODY */
	FW_HTTP_ERR_NOMEM,       /* allocation failed */
};

/* On FW_HTTP_OK *out holds the body. On any error out->data == NULL and
 * out->len == 0. *status is the HTTP status (0 when none was received).
 * *curl_code (if not NULL) is libcurl's result, for curl_easy_strerror()
 * in the caller's log line (CURLE_OK when the transfer itself worked).
 */
enum fw_http_result fw_http_get(const struct fw_config *cfg, struct fw_buf *out,
				long *status, CURLcode *curl_code);

/* Free the data and reset to empty. NULL-safe, idempotent. */
void fw_buf_free(struct fw_buf *buf);

/* Stable reason code for logs; never NULL. */
const char *fw_http_result_str(enum fw_http_result result);

#endif /* FW_HTTP_H */
