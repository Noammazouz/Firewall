#!/bin/sh
set -eu
# deploy/install.sh - brief Task 7: install the module, its boot-time load,
# the agent, its config and its systemd unit, then start the agent.
# Idempotent: safe to run again (an existing /etc/firewall-agent.conf is
# never overwritten). Build first as your normal user; run this as root:
#   make -C kernel && make -C firewall-agent
#   sudo sh deploy/install.sh

CONF=/etc/firewall-agent.conf
UNIT=firewall-agent.service

if [ "$(id -u)" -ne 0 ]; then
	echo "install.sh: must run as root (sudo sh deploy/install.sh)" >&2
	exit 1
fi

# Work from the repo root whatever the caller's directory.
cd "$(dirname "$0")/.."

step() {
	echo "==> $*"
}

step "1. checking build outputs"
if [ ! -f kernel/firewall_module.ko ] || [ ! -f firewall-agent/build/firewall-agent ]; then
	echo "install.sh: build first as your user: make -C kernel && make -C firewall-agent" >&2
	exit 1
fi

step "2. kernel module -> /lib/modules/$(uname -r)/extra, depmod, modprobe"
make -C kernel install
modprobe firewall_module
if ! lsmod | grep -q '^firewall_module '; then
	echo "install.sh: firewall_module is not loaded after modprobe" >&2
	exit 1
fi

step "3. boot-time load: /etc/modules-load.d/firewall.conf"
install -m 0644 deploy/modules-load.d/firewall.conf /etc/modules-load.d/firewall.conf

step "4. agent -> /usr/local/sbin/firewall-agent"
make -C firewall-agent install

step "5. configuration: $CONF"
if [ ! -e "$CONF" ]; then
	install -m 0640 -o root -g root deploy/firewall-agent.conf.example "$CONF"
	echo "created $CONF from the example - edit $CONF, then: systemctl restart $UNIT"
else
	echo "kept existing $CONF"
fi

step "6. systemd unit: /etc/systemd/system/$UNIT"
# A re-run may have installed a new binary or unit: restart a running agent
# so it takes effect (enable --now alone leaves the old process running).
was_active=no
if systemctl is-active --quiet "$UNIT"; then
	was_active=yes
fi
install -m 0644 "deploy/$UNIT" "/etc/systemd/system/$UNIT"
systemctl daemon-reload
systemctl enable --now "$UNIT"
if [ "$was_active" = yes ]; then
	systemctl restart "$UNIT"
fi
# status exits non-zero when the unit is not running; show it, then decide.
systemctl --no-pager status "$UNIT" || true
if ! systemctl is-active --quiet "$UNIT"; then
	echo "install.sh: $UNIT is not active - see: journalctl -u $UNIT -b" >&2
	exit 1
fi
step "done"
