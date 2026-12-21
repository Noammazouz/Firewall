/* config.c - see config.h. Pure: no I/O, no logging. */
#include "config.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

#define FW_URL_HTTP "http://"
#define FW_URL_HTTPS "https://"

/* Printable ASCII without the space: rejects whitespace, control
 * characters (including DEL) and raw non-ASCII bytes, which a valid URL
 * carries percent-encoded anyway.
 */
static bool fw_is_url_char(unsigned char c)
{
	return c > 0x20u && c < 0x7Fu;
}

static bool fw_has_prefix(const char *s, const char *prefix)
{
	return strncmp(s, prefix, strlen(prefix)) == 0;
}

/* Strictly decimal ASCII digits, no sign, no space, no empty string,
 * value in [min, max]. Written by hand: strtoul would accept a leading
 * space, a sign and "0x". Stops accumulating as soon as the value passes
 * max, so it cannot overflow however many digits follow.
 */
static bool fw_parse_decimal(const char *s, uint32_t min, uint32_t max,
			     uint32_t *out)
{
	uint64_t v = 0;
	size_t i;

	if (s[0] == '\0')
		return false;
	for (i = 0; s[i] != '\0'; i++) {
		if (s[i] < '0' || s[i] > '9')
			return false;
		if (v <= max)
			v = v * 10u + (uint64_t)(s[i] - '0');
	}
	if (v < min || v > max)
		return false;
	*out = (uint32_t)v;
	return true;
}

static enum fw_config_result fw_load_url(const char *v, struct fw_config *c)
{
	size_t len, i;

	if (v == NULL || v[0] == '\0')
		return FW_CONFIG_ERR_MISSING;
	len = strnlen(v, FW_CONFIG_URL_MAX + 1);
	if (len > FW_CONFIG_URL_MAX)
		return FW_CONFIG_ERR_INVALID;
	if (!fw_has_prefix(v, FW_URL_HTTP) && !fw_has_prefix(v, FW_URL_HTTPS))
		return FW_CONFIG_ERR_INVALID;
	for (i = 0; i < len; i++)
		if (!fw_is_url_char((unsigned char)v[i]))
			return FW_CONFIG_ERR_INVALID;
	memcpy(c->api_url, v, len);
	c->api_url[len] = '\0';
	return FW_CONFIG_OK;
}

static enum fw_config_result fw_load_lock(const char *v, struct fw_config *c)
{
	size_t len, i;

	if (v == NULL) {
		/* sizeof includes the NUL; the array has room for it. */
		memcpy(c->lock_file, FW_CONFIG_LOCK_DEFAULT,
		       sizeof(FW_CONFIG_LOCK_DEFAULT));
		return FW_CONFIG_OK;
	}
	len = strnlen(v, FW_CONFIG_PATH_MAX + 1);
	if (len == 0 || len > FW_CONFIG_PATH_MAX || v[0] != '/')
		return FW_CONFIG_ERR_INVALID;
	for (i = 0; i < len; i++)
		if ((unsigned char)v[i] < 0x20u || (unsigned char)v[i] == 0x7Fu)
			return FW_CONFIG_ERR_INVALID;
	memcpy(c->lock_file, v, len);
	c->lock_file[len] = '\0';
	return FW_CONFIG_OK;
}

enum fw_config_result fw_config_load(fw_getenv_fn get, struct fw_config *out,
				     const char **bad_name)
{
	struct fw_config c;     /* built here, copied to *out only on success */
	enum fw_config_result res;
	const char *name;
	const char *v;
	uint32_t n = 0;

	if (get == NULL || out == NULL) {
		if (bad_name != NULL)
			*bad_name = NULL;
		return FW_CONFIG_ERR_INVALID;
	}
	memset(&c, 0, sizeof(c));

	name = FW_ENV_API_URL;
	res = fw_load_url(get(name), &c);
	if (res != FW_CONFIG_OK)
		goto fail;

	name = FW_ENV_USER_ID;
	v = get(name);
	if (v == NULL || v[0] == '\0') {
		res = FW_CONFIG_ERR_MISSING;
		goto fail;
	}
	if (!fw_parse_decimal(v, FW_CONFIG_USER_ID_MIN, FW_CONFIG_USER_ID_MAX,
			      &n)) {
		res = FW_CONFIG_ERR_INVALID;
		goto fail;
	}
	c.user_id = n;

	/* Optional: unset -> default; set but empty -> invalid. */
	name = FW_ENV_POLL_INTERVAL;
	v = get(name);
	if (v == NULL) {
		c.poll_interval_s = FW_CONFIG_POLL_DEFAULT;
	} else if (fw_parse_decimal(v, FW_CONFIG_POLL_MIN, FW_CONFIG_POLL_MAX,
				    &n)) {
		c.poll_interval_s = n;
	} else {
		res = FW_CONFIG_ERR_INVALID;
		goto fail;
	}

	name = FW_ENV_LOCK_FILE;
	res = fw_load_lock(get(name), &c);
	if (res != FW_CONFIG_OK)
		goto fail;

	*out = c;
	if (bad_name != NULL)
		*bad_name = NULL;
	return FW_CONFIG_OK;

fail:
	if (bad_name != NULL)
		*bad_name = name;
	return res;
}
