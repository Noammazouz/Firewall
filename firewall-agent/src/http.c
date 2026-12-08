/* http.c - see http.h. libcurl easy interface; no logging. */
#include "http.h"

#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include <curl/curl.h>

/* The only success status. A redirect, 204 or any 4xx/5xx is a failure. */
#define FW_HTTP_STATUS_OK 200L

#define FW_HTTP_CONNECT_TIMEOUT_S 5L
#define FW_HTTP_TIMEOUT_S 10L
#define FW_HTTP_PROTOCOLS "http,https"
#define FW_HTTP_ACCEPT "Accept: application/json"
#define FW_HTTP_USER_HDR "X-User-Id: "
/* "X-User-Id: " + up to 10 digits (uint32_t) + NUL. */
#define FW_HTTP_USER_HDR_MAX (sizeof(FW_HTTP_USER_HDR) + 10u)

/* Write-callback state: a growing heap buffer plus why it stopped. */
struct fw_http_sink {
	char *data;
	size_t len;
	size_t cap;
	bool too_large;
	bool nomem;
};

/* Called by libcurl with each chunk of the body. Returning anything other
 * than size * nmemb aborts the transfer with CURLE_WRITE_ERROR; the flags
 * tell fw_http_get why.
 */
static size_t fw_http_write(char *ptr, size_t size, size_t nmemb,
			    void *userdata)
{
	struct fw_http_sink *s = userdata;
	size_t n, need, cap;
	char *p;

	if (size != 0 && nmemb > SIZE_MAX / size) {
		s->too_large = true;
		return 0;
	}
	n = size * nmemb;
	if (n > FW_HTTP_MAX_BODY - s->len) {
		s->too_large = true;
		return 0;
	}
	need = s->len + n + 1u;    /* + NUL; <= FW_HTTP_MAX_BODY + 1 */
	if (need > s->cap) {
		cap = s->cap != 0 ? s->cap : 4096u;
		while (cap < need)
			cap *= 2u;
		if (cap > FW_HTTP_MAX_BODY + 1u)
			cap = FW_HTTP_MAX_BODY + 1u;
		p = realloc(s->data, cap);
		if (p == NULL) {
			s->nomem = true;
			return 0;
		}
		s->data = p;
		s->cap = cap;
	}
	if (n != 0)
		memcpy(s->data + s->len, ptr, n);
	s->len += n;
	s->data[s->len] = '\0';
	return n;
}

/* "X-User-Id: <decimal>" built by hand from the integer: only log.c and
 * main.c may use formatted output (spec 05 criterion 1), and nothing from
 * outside the config reaches the header.
 */
static void fw_http_user_header(uint32_t user_id,
				char hdr[FW_HTTP_USER_HDR_MAX])
{
	char digits[10];
	size_t nd = 0, pos;

	do {
		digits[nd++] = (char)('0' + (int)(user_id % 10u));
		user_id /= 10u;
	} while (user_id != 0 && nd < sizeof(digits));

	pos = sizeof(FW_HTTP_USER_HDR) - 1u;
	memcpy(hdr, FW_HTTP_USER_HDR, pos);
	while (nd > 0)
		hdr[pos++] = digits[--nd];
	hdr[pos] = '\0';
}

void fw_buf_free(struct fw_buf *buf)
{
	if (buf == NULL)
		return;
	free(buf->data);
	buf->data = NULL;
	buf->len = 0;
}

enum fw_http_result fw_http_get(const struct fw_config *cfg, struct fw_buf *out,
				long *status, CURLcode *curl_code)
{
	char user_hdr[FW_HTTP_USER_HDR_MAX];
	struct fw_http_sink sink = { 0 };
	struct curl_slist *headers = NULL, *tmp;
	enum fw_http_result res;
	CURLcode rc = CURLE_OK;
	long code = 0;
	CURL *curl;

	if (out != NULL) {
		out->data = NULL;
		out->len = 0;
	}
	if (status != NULL)
		*status = 0;
	if (curl_code != NULL)
		*curl_code = CURLE_OK;
	if (cfg == NULL || out == NULL || status == NULL) {
		rc = CURLE_BAD_FUNCTION_ARGUMENT;
		res = FW_HTTP_ERR_TRANSPORT;
		goto done;
	}

	curl = curl_easy_init();
	if (curl == NULL) {
		rc = CURLE_FAILED_INIT;
		res = FW_HTTP_ERR_NOMEM;
		goto done;
	}

	/* curl_slist_append copies the string; keep the old head on failure
	 * so it can still be freed.
	 */
	fw_http_user_header(cfg->user_id, user_hdr);
	tmp = curl_slist_append(headers, user_hdr);
	if (tmp == NULL) {
		rc = CURLE_OUT_OF_MEMORY;
		res = FW_HTTP_ERR_NOMEM;
		goto cleanup;
	}
	headers = tmp;
	tmp = curl_slist_append(headers, FW_HTTP_ACCEPT);
	if (tmp == NULL) {
		rc = CURLE_OUT_OF_MEMORY;
		res = FW_HTTP_ERR_NOMEM;
		goto cleanup;
	}
	headers = tmp;

	/* Each option checked: a failure here (e.g. a libcurl built without
	 * one of the protocols) must not turn into an unhardened request.
	 */
	/* Passed as a pointer, not the const array itself: libcurl's gcc
	 * type check (typecheck-gcc.h curlcheck_string) accepts char * and
	 * const char *; libcurl copies the string.
	 */
	rc = curl_easy_setopt(curl, CURLOPT_URL, (const char *)cfg->api_url);
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_PROTOCOLS_STR,
				      FW_HTTP_PROTOCOLS);
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 0L);
	/* The agent talks to one configured URL: a stray http_proxy or
	 * ALL_PROXY in a manual run's environment must not redirect it ("*"
	 * bypasses the proxy for every host). The unit sets no proxy
	 * variables; this makes manual runs behave the same.
	 */
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_NOPROXY, "*");
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT,
				      FW_HTTP_CONNECT_TIMEOUT_S);
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_TIMEOUT, FW_HTTP_TIMEOUT_S);
	/* No SIGALRM-based DNS timeouts: the agent will own its signals. */
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION,
				      fw_http_write);
	if (rc == CURLE_OK)
		rc = curl_easy_setopt(curl, CURLOPT_WRITEDATA, &sink);
	if (rc != CURLE_OK) {
		res = rc == CURLE_OUT_OF_MEMORY ? FW_HTTP_ERR_NOMEM
						: FW_HTTP_ERR_TRANSPORT;
		goto cleanup;
	}

	rc = curl_easy_perform(curl);
	/* The status is read even after a failed transfer, for the log. */
	if (curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &code) != CURLE_OK)
		code = 0;
	*status = code;

	if (rc != CURLE_OK) {
		if (sink.too_large)
			res = FW_HTTP_ERR_TOO_LARGE;
		else if (sink.nomem || rc == CURLE_OUT_OF_MEMORY)
			res = FW_HTTP_ERR_NOMEM;
		else
			res = FW_HTTP_ERR_TRANSPORT;
		goto cleanup;
	}
	if (code != FW_HTTP_STATUS_OK) {
		res = FW_HTTP_ERR_STATUS;       /* body discarded below */
		goto cleanup;
	}

	if (sink.data == NULL) {
		/* Success status with an empty body: hand back an empty,
		 * NUL-terminated buffer; the parser rejects it as invalid JSON.
		 */
		sink.data = calloc(1, 1);
		if (sink.data == NULL) {
			rc = CURLE_OUT_OF_MEMORY;
			res = FW_HTTP_ERR_NOMEM;
			goto cleanup;
		}
	}
	out->data = sink.data;
	out->len = sink.len;
	sink.data = NULL;               /* ownership moved to *out */
	res = FW_HTTP_OK;

cleanup:
	/* The header list must outlive curl_easy_perform (libcurl < 8.24.0
	 * does not copy it), so it is freed only here, after the handle.
	 */
	curl_easy_cleanup(curl);
	curl_slist_free_all(headers);
	free(sink.data);
done:
	if (curl_code != NULL)
		*curl_code = rc;
	return res;
}

const char *fw_http_result_str(enum fw_http_result result)
{
	switch (result) {
	case FW_HTTP_OK:
		return "ok";
	case FW_HTTP_ERR_TRANSPORT:
		return "transport";
	case FW_HTTP_ERR_STATUS:
		return "http-status";
	case FW_HTTP_ERR_TOO_LARGE:
		return "body-too-large";
	case FW_HTTP_ERR_NOMEM:
		return "out-of-memory";
	}
	return "unknown";
}
