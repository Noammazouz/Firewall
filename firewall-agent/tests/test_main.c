#include <stdio.h>

#include "test_harness.h"

int test_failures;

int main(void)
{
	run_protocol_tests();
	run_rules_tests();

	printf("%d failure(s)\n", test_failures);
	return test_failures == 0 ? 0 : 1;
}
