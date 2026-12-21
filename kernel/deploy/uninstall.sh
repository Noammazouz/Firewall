#!/bin/sh
set -eu
# deploy/uninstall.sh - reverse of deploy/install.sh, in reverse order.
# Idempotent. Leaves /etc/firewall-agent.conf (operator data) in place.
#   sudo sh deploy/uninstall.sh

CONF=/etc/firewall-agent.conf
UNIT=firewall-agent.service
DOC=/usr/local/share/doc/firewall-agent/README.md

if [ "$(id -u)" -ne 0 ]; then
	echo "uninstall.sh: must run as root (sudo sh deploy/uninstall.sh)" >&2
	exit 1
fi

cd "$(dirname "$0")/.."

step() {
	echo "==> $*"
}

step "1. stop and disable $UNIT, remove the unit"
if [ -e "/etc/systemd/system/$UNIT" ]; then
	systemctl disable --now "$UNIT"
	rm -f "/etc/systemd/system/$UNIT"
else
	echo "no /etc/systemd/system/$UNIT"
fi
systemctl daemon-reload

step "2. remove /usr/local/sbin/firewall-agent and $DOC"
make -C firewall-agent uninstall
rm -f "$DOC"
# || true: the directory may already be gone, or hold files someone else
# put there ("not empty"); neither is an error for the uninstall.
rmdir "$(dirname "$DOC")" 2>/dev/null || true

step "3. remove /etc/modules-load.d/firewall.conf"
rm -f /etc/modules-load.d/firewall.conf

step "4. unload firewall_module"
if lsmod | grep -q '^firewall_module '; then
	modprobe -r firewall_module
else
	echo "firewall_module is not loaded"
fi

step "5. remove the module from /lib/modules/$(uname -r)/extra, depmod"
make -C kernel uninstall

# dracut copies the module named in modules-load.d into the initramfs; without
# this the next boot still loads the removed module (M15, 2026-12-20).
step "6. initramfs: update-initramfs -u -k $(uname -r) (drop the boot-time copy)"
if ! command -v update-initramfs >/dev/null 2>&1; then
	echo "uninstall.sh: update-initramfs not found; run 'update-initramfs -u -k $(uname -r)' by hand, or the next boot may still load firewall_module" >&2
	exit 1
fi
if ! update-initramfs -u -k "$(uname -r)"; then
	echo "uninstall.sh: update-initramfs failed; the next boot may still load firewall_module" >&2
	exit 1
fi

echo "kept $CONF (operator data) - remove it by hand if no longer needed"
step "done"
