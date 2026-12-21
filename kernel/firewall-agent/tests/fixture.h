/* Test-only helper: load a file into an exact-size heap buffer. The buffer
 * is NOT NUL-terminated, so a parser that ignores `len` reads past it and
 * ASan reports it. Caller free()s. Returns NULL on any error.
 */
#ifndef TEST_FIXTURE_H
#define TEST_FIXTURE_H

#include <stddef.h>

/* tests/fixtures/<name>; `make test` runs from firewall-agent/. */
char *fixture_load(const char *name, size_t *len);

/* Any path (used for FW_REAL_RESPONSE). */
char *fixture_load_path(const char *path, size_t *len);

#endif /* TEST_FIXTURE_H */
