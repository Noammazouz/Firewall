import fs from 'node:fs';
import path from 'node:path';
import { API_ROUTES } from '@/components/tabs/ApiInterfaceTab';

const HTTP_DIR = path.resolve(__dirname, '../../../../node-service/src/adapters/in/http');

const read = (file: string): string => fs.readFileSync(path.join(HTTP_DIR, file), 'utf8');

/** `METHOD /path` for each `<object>.<method>('/path'` in the source of the API. */
function routesIn(source: string, object: string, prefix: string): string[] {
  const route = new RegExp(`\\b${object}\\.(get|post|put|patch|delete)\\(\\s*'([^']+)'`, 'g');
  return [...source.matchAll(route)].map(
    ([, method, routePath]) => `${method?.toUpperCase()} ${prefix}${routePath}`
  );
}

it('lists exactly the routes of the API', () => {
  const inRouter = [
    ...routesIn(read('server.ts'), 'app', ''),
    ...routesIn(read('routes/firewallRoutes.ts'), 'router', '/api/firewall'),
  ];
  expect(read('server.ts')).toContain("app.use('/api/firewall', firewallRoutes)");
  expect(API_ROUTES.map(({ method, path: routePath }) => `${method} ${routePath}`).sort()).toEqual(
    inRouter.sort()
  );
});
