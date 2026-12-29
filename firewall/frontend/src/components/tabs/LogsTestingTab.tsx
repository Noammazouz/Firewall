import type { ReactElement } from 'react';

export function LogsTestingTab(): ReactElement {
  return (
    <>
      <p>
        No log source is connected yet, so the logs of the packets that the firewall drops are not
        shown here.
      </p>
      <p>To see them, run this in the VM where the kernel module is loaded:</p>
      <pre className="overflow-x-auto rounded-md bg-slate-100 p-3">
        <code>sudo dmesg | grep &apos;firewall_module: dropped&apos;</code>
      </pre>
    </>
  );
}
