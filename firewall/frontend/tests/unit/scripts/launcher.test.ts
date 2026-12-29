import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPTS = path.resolve(__dirname, '../../../scripts');
const UNKNOWN_OPTION = '--no-such-option';

/** Loaded into every Node process of a launcher: names the address a server would listen on, then stops. */
const REPORT_LISTEN_FILE = './reportListen.cjs';
const REPORT_LISTEN = `
  const { writeSync } = require('node:fs');
  require('node:net').Server.prototype.listen = (port, host) => {
    writeSync(1, 'LISTEN ' + host + ' ' + port + require('node:os').EOL);
    process.exit(0);
  };
`;

/** The launchers run as real processes. An unknown option makes Next.js itself stop at once. */
describe('launchers', () => {
  let directory = '';

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'firewall-launcher-'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true });
  });

  function run(
    script: string,
    port: string | undefined,
    ...args: string[]
  ): SpawnSyncReturns<string> {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.PORT;
    if (port !== undefined) env.PORT = port;
    return spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], {
      cwd: directory,
      env,
      encoding: 'utf8',
      timeout: 30_000,
    });
  }

  it('dev names .env.example when .env.dev is missing', () => {
    const result = run('dev.mjs', '3001');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Copy .env.example to .env.dev');
  });

  it.each(['0', '65536', '70000', 'abc', ''])('start refuses PORT=%j with exit code 1', port => {
    const result = run('start.mjs', port);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      'Invalid front-end settings:\n  - PORT must be a whole number from 1 to 65535\n'
    );
  });

  it('start refuses a missing PORT', () => {
    expect(run('start.mjs', undefined).status).toBe(1);
  });

  it('dev refuses a wrong PORT from .env.dev', () => {
    fs.writeFileSync(path.join(directory, '.env.dev'), 'PORT=70000\n');
    const result = run('dev.mjs', undefined);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('PORT must be');
    expect(result.stderr).not.toContain('70000');
  });

  it('dev loads PORT from .env.dev, starts Next.js and returns its exit code', () => {
    fs.writeFileSync(path.join(directory, '.env.dev'), 'PORT=3001\n');
    const result = run('dev.mjs', undefined, UNKNOWN_OPTION);
    expect(result.stderr).toContain(`unknown option '${UNKNOWN_OPTION}'`);
    expect(result.status).toBe(1);
  });

  // There is no login yet, so the page must not be reachable from the network. Next.js itself decides what it listens
  // on, so this asks the real Next.js, not only the launcher's argument list.
  it.each(['dev.mjs', 'start.mjs'])('%s listens on 127.0.0.1 only', script => {
    fs.writeFileSync(path.join(directory, '.env.dev'), '');
    fs.writeFileSync(path.join(directory, REPORT_LISTEN_FILE), REPORT_LISTEN);
    const env = { ...process.env, NODE_OPTIONS: `--require ${REPORT_LISTEN_FILE}` };
    const replaced = jest.replaceProperty(process, 'env', env);
    const result = run(script, '3001');
    replaced.restore();
    expect(result.stdout.match(/LISTEN .+/g)).toEqual(['LISTEN 127.0.0.1 3001']);
  });
});
