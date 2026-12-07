# firewall-agent build. Run from firewall-agent/ in the Ubuntu VM.
#   make        build build/firewall-agent
#   make test   build and run build/test_runner under ASan + UBSan
#   make probe  build build/fw-probe (VM test tool for the kernel module;
#               never installed, not part of the agent)
#   make clean
#   make install    (root) copy build/firewall-agent to /usr/local/sbin
#   make uninstall  (root) remove it

PKGS := libcurl libcjson libnl-3.0 libnl-genl-3.0

CC ?= cc
BUILD := build

CPPFLAGS := $(shell pkg-config --cflags $(PKGS)) -I../kernel -Isrc
LDLIBS := $(shell pkg-config --libs $(PKGS))

CFLAGS := -std=c11 -O2 -g -Wall -Wextra -Werror -Wformat=2 -Wconversion \
	-Wshadow -Wstrict-prototypes -Wmissing-prototypes \
	-D_POSIX_C_SOURCE=200809L

SAN_FLAGS := -fsanitize=address,undefined -fno-omit-frame-pointer

# Agent sources that have no main(); later specs add them here so the test
# build links them without src/main.c.
LIB_SRCS := src/rules.c src/netlink.c src/config.c src/http.c src/sync.c src/agent.c src/log.c

AGENT_SRCS := src/main.c $(LIB_SRCS)
TEST_SRCS := $(wildcard tests/*.c) $(LIB_SRCS)
PROBE_SRCS := probe/fw_probe.c src/netlink.c

.PHONY: all test probe clean install uninstall

# Installed path of the agent (deploy/firewall-agent.service ExecStart=).
SBINDIR := /usr/local/sbin

all: $(BUILD)/firewall-agent

$(BUILD):
	mkdir -p $(BUILD)

# The shared protocol header and src/*.h are prerequisites so that editing
# them rebuilds the binaries (otherwise `make test` re-runs a stale runner).
$(BUILD)/firewall-agent: $(AGENT_SRCS) ../kernel/firewall_protocol.h $(wildcard src/*.h) | $(BUILD)
	$(CC) $(CPPFLAGS) $(CFLAGS) $(AGENT_SRCS) -o $@ $(LDLIBS)

$(BUILD)/test_runner: $(TEST_SRCS) ../kernel/firewall_protocol.h $(wildcard src/*.h) $(wildcard tests/*.h) | $(BUILD)
	$(CC) $(CPPFLAGS) $(CFLAGS) $(SAN_FLAGS) $(TEST_SRCS) -o $@ $(LDLIBS)

# Same CFLAGS as the agent, no sanitizers.
$(BUILD)/fw-probe: $(PROBE_SRCS) ../kernel/firewall_protocol.h $(wildcard src/*.h) | $(BUILD)
	$(CC) $(CPPFLAGS) $(CFLAGS) $(PROBE_SRCS) -o $@ $(LDLIBS)

probe: $(BUILD)/fw-probe

test: $(BUILD)/test_runner
	./$(BUILD)/test_runner

clean:
	rm -rf $(BUILD)

# install/uninstall run as root (deploy/install.sh) and never build:
# compiling as root would leave root-owned files in build/.
install:
	@test -f $(BUILD)/firewall-agent || { echo "$(BUILD)/firewall-agent is missing - build first as your user: make -C firewall-agent" >&2; exit 1; }
	install -D -m 0755 $(BUILD)/firewall-agent $(DESTDIR)$(SBINDIR)/firewall-agent

uninstall:
	rm -f $(DESTDIR)$(SBINDIR)/firewall-agent
