import fs from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '@/server/env';
import { CONSTANTS, Environment, getConfig, InvalidSettingsError, parseEnv } from '@/server/env';

const VALID = {
  ENV: 'dev',
  PORT: '3001',
  SERVER_URL: 'http://localhost:3000',
  FIREWALL_USER_ID: '1',
};

type Raw = Record<string, string | undefined>;

function messageFor(raw: Raw): string {
  try {
    parseEnv(raw);
  } catch (error) {
    if (error instanceof InvalidSettingsError) return error.message;
    throw error;
  }
  throw new Error('parseEnv accepted settings that are wrong');
}

/** The variables that the message names, one per line after the heading. */
function namesIn(message: string): string[] {
  return message
    .split('\n')
    .slice(1)
    .map(line => line.trim().split(' ')[1] ?? '');
}

describe('parseEnv', () => {
  it('returns typed values, the derived flags and nothing else', () => {
    expect(parseEnv({ ...VALID, PATH: '/usr/bin' })).toEqual({
      ENV: Environment.Dev,
      PORT: 3001,
      SERVER_URL: 'http://localhost:3000',
      FIREWALL_USER_ID: 1,
      IS_DEVELOPMENT: true,
      IS_PRODUCTION: false,
    });
  });

  it('sets the flags for production', () => {
    expect(parseEnv({ ...VALID, ENV: 'production' })).toMatchObject({
      IS_DEVELOPMENT: false,
      IS_PRODUCTION: true,
    });
  });

  it('returns a frozen object', () => {
    const config = parseEnv(VALID) as { -readonly [Key in keyof AppConfig]: AppConfig[Key] };
    expect(() => {
      config.PORT = 1;
    }).toThrow(TypeError);
  });

  it.each([
    ['PORT', '1', 1],
    ['PORT', '65535', 65535],
    ['FIREWALL_USER_ID', '1', 1],
    ['FIREWALL_USER_ID', '2147483647', 2147483647],
    ['SERVER_URL', 'http://localhost:3000/', 'http://localhost:3000'],
    ['SERVER_URL', 'https://api.example.test', 'https://api.example.test'],
    ['SERVER_URL', 'HTTP://Backend:3000', 'http://backend:3000'],
    ['SERVER_URL', 'http://[::1]:3000', 'http://[::1]:3000'],
  ])('accepts %s=%s', (name, value, expected) => {
    expect(parseEnv({ ...VALID, [name]: value })).toHaveProperty(name, expected);
  });

  it.each([
    ['ENV', undefined],
    ['ENV', ''],
    ['ENV', 'prod'],
    ['ENV', 'development'],
    ['ENV', 'Dev'],
    ['PORT', undefined],
    ['PORT', ''],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '-1'],
    ['PORT', '3001.5'],
    ['PORT', 'abc'],
    ['PORT', '1e3'],
    ['FIREWALL_USER_ID', undefined],
    ['FIREWALL_USER_ID', ''],
    ['FIREWALL_USER_ID', '0'],
    ['FIREWALL_USER_ID', '-1'],
    ['FIREWALL_USER_ID', '2147483648'],
    ['FIREWALL_USER_ID', '1.5'],
    ['FIREWALL_USER_ID', 'admin'],
    ['SERVER_URL', undefined],
    ['SERVER_URL', ''],
    ['SERVER_URL', 'localhost:3000'],
    ['SERVER_URL', 'ftp://x'],
    ['SERVER_URL', 'http://'],
    ['SERVER_URL', 'http://u:p@x'],
    ['SERVER_URL', 'http://u@x'],
    ['SERVER_URL', 'http://x/api'],
    ['SERVER_URL', 'http://x//'],
    ['SERVER_URL', 'http://x?a=1'],
    ['SERVER_URL', 'http://x/?'],
    ['SERVER_URL', 'http://x#top'],
    ['SERVER_URL', 'http:x'],
    ['SERVER_URL', 'http:\\\\x'],
    ['SERVER_URL', ' http://x'],
    ['SERVER_URL', 'http://x:65536'],
  ])('refuses %s=%s and names only that variable', (name, value) => {
    expect(namesIn(messageFor({ ...VALID, [name]: value }))).toEqual([name]);
  });

  it('names every wrong variable with its rule, and no value', () => {
    const message = messageFor({ ...VALID, PORT: '70000', SERVER_URL: 'http://u:hunter2@x' });

    expect(namesIn(message)).toEqual(['PORT', 'SERVER_URL']);
    expect(message).toContain('whole number from 1 to 65535');
    expect(message).toContain('must start with http:// or https://');
    expect(message).not.toContain('70000');
    expect(message).not.toContain('hunter2');
  });

  it('names all four when nothing is set', () => {
    expect(namesIn(messageFor({}))).toEqual(['ENV', 'PORT', 'SERVER_URL', 'FIREWALL_USER_ID']);
  });
});

describe('getConfig', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  it('reads process.env on the first call and not again', () => {
    process.env = { ...originalEnv, ...VALID };
    const first = getConfig();
    process.env = { ...originalEnv, ...VALID, PORT: '4000' };

    expect(first.PORT).toBe(3001);
    expect(getConfig()).toBe(first);
  });
});

describe('CONSTANTS', () => {
  it('has only paths that the API serves', () => {
    const http = path.resolve(__dirname, '../../../../node-service/src/adapters/in/http');
    const server = fs.readFileSync(path.join(http, 'server.ts'), 'utf8');
    const router = fs.readFileSync(path.join(http, 'routes/firewallRoutes.ts'), 'utf8');
    const prefix = /app\.use\('([^']+)', firewallRoutes\)/.exec(server)?.[1];
    const served = [
      ...[...server.matchAll(/app\.get\('([^']+)'/g)].map(match => match[1]),
      ...[...router.matchAll(/router\.\w+\('([^']+)'/g)].map(match => `${prefix}${match[1]}`),
    ];

    expect(new Set(Object.values(CONSTANTS.API_PATHS))).toEqual(new Set(served));
  });

  it('gives a call to the API a time limit', () => {
    expect(CONSTANTS.API_TIMEOUT_MS).toBeGreaterThan(0);
  });
});
