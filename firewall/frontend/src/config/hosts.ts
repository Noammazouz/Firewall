/**
 * The only host names the front end answers to. It has no login yet, and listening on 127.0.0.1 does not keep out a
 * foreign web page that points its own domain name at this computer (DNS rebinding).
 */
const ALLOWED_HOST_NAMES: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost']);

const PORT_SUFFIX = /:[0-9]*$/;

/** Takes the `Host` header. The port does not matter. */
export function isAllowedHost(host: string): boolean {
  return ALLOWED_HOST_NAMES.has(host.toLowerCase().replace(PORT_SUFFIX, ''));
}

export const FORBIDDEN_HOST_TEXT = 'This host name is not allowed.';

/** Sent with every answer: no page, of this site or another, may show this one in a frame. */
export const FRAME_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
];
