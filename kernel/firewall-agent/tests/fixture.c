#include <stdio.h>
#include <stdlib.h>

#include "fixture.h"

#define FIXTURE_DIR "tests/fixtures/"
#define FIXTURE_PATH_MAX 512

char *fixture_load_path(const char *path, size_t *len)
{
	FILE *f;
	long size;
	size_t n;
	char *buf;

	f = fopen(path, "rb");
	if (f == NULL)
		return NULL;
	if (fseek(f, 0, SEEK_END) != 0) {
		fclose(f);
		return NULL;
	}
	size = ftell(f);
	if (size < 0 || fseek(f, 0, SEEK_SET) != 0) {
		fclose(f);
		return NULL;
	}
	n = (size_t)size;

	buf = malloc(n > 0 ? n : 1);	/* exact size: no trailing NUL */
	if (buf == NULL) {
		fclose(f);
		return NULL;
	}
	if (fread(buf, 1, n, f) != n) {
		free(buf);
		fclose(f);
		return NULL;
	}
	fclose(f);
	*len = n;
	return buf;
}

char *fixture_load(const char *name, size_t *len)
{
	char path[FIXTURE_PATH_MAX];
	int n = snprintf(path, sizeof(path), FIXTURE_DIR "%s", name);

	if (n < 0 || (size_t)n >= sizeof(path))
		return NULL;
	return fixture_load_path(path, len);
}
