// `npm run dev`: starts `next dev` with the settings of .env.dev.
//
// Next.js does not load a file with that name, and `node --env-file` breaks `next dev` (it passes the flag on in
// NODE_OPTIONS, which Node refuses). A variable that is already set in the shell wins over the file.
import { existsSync } from 'node:fs';
import { launchNext } from './launchNext.mjs';

const ENV_FILE = '.env.dev';

if (!existsSync(ENV_FILE)) {
  console.error(`${ENV_FILE} not found. Copy .env.example to ${ENV_FILE} and check its values.`);
  process.exit(1);
}
process.loadEnvFile(ENV_FILE);
await launchNext('dev');
