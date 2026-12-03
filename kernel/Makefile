obj-m += firewall_module.o

# `make SELFTEST=1` builds the in-kernel ruleset self-test into the module.
# Plain `make` does not. Run `make clean` when switching between the two.
ifdef SELFTEST
ccflags-y += -DFIREWALL_SELFTEST
endif

.PHONY: all clean

all:
	make -C /lib/modules/$(shell uname -r)/build M=$(PWD) modules

clean:
	make -C /lib/modules/$(shell uname -r)/build M=$(PWD) clean
