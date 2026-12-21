/* Tiny assert harness: no external test dependency. Failures are counted,
 * not fatal, so one run lists every broken expectation.
 */
#ifndef TEST_HARNESS_H
#define TEST_HARNESS_H

#include <stdio.h>

extern int test_failures;

#define ASSERT_TRUE(expr)                                                   \
	do {                                                                \
		if (!(expr)) {                                              \
			printf("  FAIL %s:%d: %s\n", __FILE__, __LINE__,    \
			       #expr);                                      \
			test_failures++;                                    \
		}                                                           \
	} while (0)

#define ASSERT_EQ_INT(a, b)                                                 \
	do {                                                                \
		long long assert_a_ = (long long)(a);                       \
		long long assert_b_ = (long long)(b);                       \
		if (assert_a_ != assert_b_) {                               \
			printf("  FAIL %s:%d: %s == %s (%lld vs %lld)\n",   \
			       __FILE__, __LINE__, #a, #b, assert_a_,       \
			       assert_b_);                                  \
			test_failures++;                                    \
		}                                                           \
	} while (0)

#define RUN_TEST(fn)                                                        \
	do {                                                                \
		printf("RUN  %s\n", #fn);                                   \
		fn();                                                       \
	} while (0)

/* Suite entry points, one per tests/test_*.c file. */
void run_protocol_tests(void);
void run_rules_tests(void);
void run_netlink_tests(void);
void run_config_tests(void);
void run_sync_tests(void);
void run_agent_tests(void);

#endif /* TEST_HARNESS_H */
