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
DOC=/usr/local/share/doc/firewall-agent/README.md

if [ "$(id -u)" -ne 0 ]; then
	echo "install.sh: must run as root (sudo sh deploy/install.sh)" >&2
	exit 1
fi

# Work from the repo root whatever the caller's directory.
cd "$(dirname "$0")/.."

step() {
	echo "==> $*"
}

# Whether the agent was running before this run: step 2 may stop it to
# reload the module, and step 6 restarts it on the new binary and unit
# (enable --now alone leaves an old process running).
was_active=no
if systemctl is-active --quiet "$UNIT"; then
	was_active=yes
fi

step "1. checking build outputs"
if [ ! -f kernel/firewall_module.ko ] || [ ! -f firewall-agent/build/firewall-agent ]; then
	echo "install.sh: build first as your user: make -C kernel && make -C firewall-agent" >&2
	exit 1
fi

step "2. kernel module -> /lib/modules/$(uname -r)/extra, depmod, modprobe"
make -C kernel install
# modprobe leaves an already-loaded module alone, so a re-run would keep
# the old code running. srcversion is modpost's checksum of the module's
# sources (MODULE_VERSION turns it on); the loaded module shows it in sysfs.
# Equal -> the running module is the one just installed.
if lsmod | grep -q '^firewall_module '; then
	old_src=$(cat /sys/module/firewall_module/srcversion 2>/dev/null || true)
	new_src=$(modinfo -F srcversion kernel/firewall_module.ko 2>/dev/null || true)
	if [ -n "$old_src" ] && [ "$old_src" = "$new_src" ]; then
		echo "module up to date (srcversion $old_src), not reloaded"
	else
		echo "reloading firewall_module (${old_src:-unknown} -> ${new_src:-unknown}); nothing is filtered until the agent's next sync"
		if [ "$was_active" = yes ]; then
			systemctl stop "$UNIT"
		fi
		# A failed unload (module in use) keeps the old module and its
		# rules: restart the agent we stopped and report, never leave
		# the host with the agent down.
		if ! modprobe -r firewall_module; then
			if [ "$was_active" = yes ]; then
				systemctl start "$UNIT"
			fi
			echo "install.sh: could not unload firewall_module; the old module stays loaded" >&2
			exit 1
		fi
		modprobe firewall_module
	fi
else
	modprobe firewall_module
fi
if ! lsmod | grep -q '^firewall_module '; then
	echo "install.sh: firewall_module is not loaded after modprobe" >&2
	exit 1
fi

step "3. boot-time load: /etc/modules-load.d/firewall.conf"
install -m 0644 deploy/modules-load.d/firewall.conf /etc/modules-load.d/firewall.conf

step "4. agent -> /usr/local/sbin/firewall-agent, README -> $DOC"
make -C firewall-agent install
# The unit's Documentation= points here.
install -D -m 0644 README.md "$DOC"

step "5. configuration: $CONF"
if [ ! -e "$CONF" ]; then
	install -m 0640 -o root -g root deploy/firewall-agent.conf.example "$CONF"
	echo "created $CONF from the example - edit $CONF, then: systemctl restart $UNIT"
else
	echo "kept existing $CONF"
fi

step "6. systemd unit: /etc/systemd/system/$UNIT"
# A re-run may have installed a new binary or unit: restart an agent that
# was running (was_active is set at the top of the script).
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

# Last, so a failure here never leaves the agent down. Ubuntu's dracut copies
# the module named in modules-load.d into the initramfs; without this the next
# boot loads the copy from the last initramfs build (M15, 2026-12-20).
step "7. initramfs: update-initramfs -u -k $(uname -r) (the boot-time copy of the module)"
if ! command -v update-initramfs >/dev/null 2>&1; then
	echo "install.sh: update-initramfs not found; run 'update-initramfs -u -k $(uname -r)' by hand, or the next boot may load an older firewall_module" >&2
	exit 1
fi
if ! update-initramfs -u -k "$(uname -r)"; then
	echo "install.sh: update-initramfs failed; the next boot may load an older firewall_module" >&2
	exit 1
fi
step "done"
