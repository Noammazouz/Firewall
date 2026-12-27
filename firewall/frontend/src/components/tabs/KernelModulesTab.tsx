import type { ReactElement } from 'react';

export function KernelModulesTab(): ReactElement {
  return (
    <>
      <p>
        The kernel module that filters packets runs on a Linux machine. It drops IPv4 packets that
        match a rule, both when they arrive and when the machine sends them.
      </p>
      <p>
        An agent on the same machine asks the API for the rules, every 10 seconds unless it is
        configured otherwise. It hands the module the complete set of active blacklist rules for IP
        addresses and ports over Generic Netlink.
      </p>
      <p>
        The module starts with no rules. If a request or an update fails, it keeps the last set that
        it accepted.
      </p>
      <p>This page cannot see whether the module is loaded or the agent is running.</p>
    </>
  );
}
