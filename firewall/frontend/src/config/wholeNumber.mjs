// Plain JavaScript, because two very different places need the same rule: src/server/env.ts, and the launcher in
// scripts/, which runs before Next.js and cannot load TypeScript or a `server-only` module.

export const MAX_PORT = 65535;

/**
 * True for the text of a whole number from 1 to `max`. Digits only: `Number()` alone would also accept
 * "", " 1 ", "0x10" and "1e3".
 *
 * @param {string | undefined} text
 * @param {number} max
 * @returns {boolean}
 */
export function isWholeNumberUpTo(text, max) {
  if (text === undefined || !/^[0-9]+$/.test(text)) return false;
  const value = Number(text);
  return value >= 1 && value <= max;
}

/**
 * The same rule in words, for an error message.
 *
 * @param {number} max
 * @returns {string}
 */
export function wholeNumberRule(max) {
  return `must be a whole number from 1 to ${max}`;
}
