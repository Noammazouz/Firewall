obj-m += firewall_module.o

# `make SELFTEST=1` builds the in-kernel ruleset self-test into the module.
# Plain `make` does not. Run `make clean` when switching between the two.
ifdef SELFTEST
ccflags-y += -DFIREWALL_SELFTEST
endif

# `make install` / `make uninstall` run as root (deploy/install.sh). They
# never build: compiling as root would leave root-owned files in the tree,
# so build first as your user with `make`.
KVER ?= $(shell uname -r)
MODDIR := /lib/modules/$(KVER)/extra

.PHONY: all clean install uninstall

all:
	make -C /lib/modules/$(shell uname -r)/build M=$(PWD) modules

clean:
	make -C /lib/modules/$(shell uname -r)/build M=$(PWD) clean

install:
	@test -f firewall_module.ko || { echo "firewall_module.ko is missing - build first as your user: make -C kernel" >&2; exit 1; }
	mkdir -p $(MODDIR)
	install -m 0644 firewall_module.ko $(MODDIR)/
	depmod -a $(KVER)

uninstall:
	rm -f $(MODDIR)/firewall_module.ko
	depmod -a $(KVER)
