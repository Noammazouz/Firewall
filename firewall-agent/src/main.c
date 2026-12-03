/* firewall-agent entry point.
 *
 * Spec 01 scaffold: the only behaviour is --version. HTTP, JSON and Netlink
 * arrive in later specs.
 */
#include <stdio.h>
#include <string.h>

#include "agent_version.h"
#include "firewall_protocol.h"

#define EXIT_USAGE 2

int main(int argc, char **argv)
{
	if (argc == 2 && strcmp(argv[1], "--version") == 0) {
		printf("firewall-agent %s (protocol %d)\n",
		       FIREWALL_AGENT_VERSION, FIREWALL_GENL_VERSION);
		return 0;
	}

	fprintf(stderr, "usage: %s --version\n",
		argc > 0 ? argv[0] : "firewall-agent");
	return EXIT_USAGE;
}
