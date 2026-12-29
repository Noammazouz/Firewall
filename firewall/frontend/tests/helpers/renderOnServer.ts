import { setImmediate } from 'node:timers';
import type { ReactNode } from 'react';
import { prerenderToNodeStream } from 'react-dom/static.node';

// React's server renderer needs it, and jsdom hides Node's own.
globalThis.setImmediate = setImmediate;

/** The HTML as the server sends it, after every async component has finished. */
export async function renderOnServer(node: ReactNode): Promise<string> {
  // No limit: a finished part stays in its place, instead of being sent later and moved by a script.
  const { prelude } = await prerenderToNodeStream(node, { progressiveChunkSize: Infinity });
  let html = '';
  for await (const chunk of prelude) html += String(chunk);
  return html;
}
