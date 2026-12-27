/*
 * Stands in for `next/cache` in Jest (jest.config.ts). A browser never gets this module: a client component has only a
 * reference to a server action. Jest loads the action itself, and the real module needs more of Node than jsdom has.
 */
export function refresh(): void {}
