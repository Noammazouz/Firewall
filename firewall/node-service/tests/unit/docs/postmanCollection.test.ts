import { readFileSync } from 'fs';
import { join } from 'path';
import type { Router } from 'express';
import { createFirewallRoutes } from '../../../src/adapters/in/http/routes/firewallRoutes';
import type { IpController } from '../../../src/adapters/in/http/controllers/IpController';
import type { DomainController } from '../../../src/adapters/in/http/controllers/DomainController';
import type { PortController } from '../../../src/adapters/in/http/controllers/PortController';
import type { RulesController } from '../../../src/adapters/in/http/controllers/RulesController';

/**
 * Structure test for the Postman files in docs/postman/ (spec 36). It cannot run the collection (no
 * newman, plan ruling 20 - the Collection Runner is the user's manual check M4); it pins what a
 * reader of the files would otherwise have to trust: valid JSON, the v2.1 schema, the environment's
 * two keys, a request per registered route, a test script per request, 202 + operation_id on every
 * write, a 400 + code negative case, and no secret.
 *
 * It reads exactly two fixed paths below - never a path from user input.
 */
const COLLECTION_PATH = join(
  __dirname,
  '../../../../docs/postman/firewall.postman_collection.json'
);
const ENVIRONMENT_PATH = join(__dirname, '../../../../docs/postman/dev.postman_environment.json');

const SCHEMA_V21 = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const NEGATIVE_FOLDER = '6 Negative';
const SECRET_PATTERN = /amqps?:\/\/|password|secret/i;

interface PostmanEvent {
  listen: string;
  script: { exec: string[] };
}

interface PostmanRequestItem {
  name: string;
  event?: PostmanEvent[];
  request: {
    method: string;
    header: Array<{ key: string; value: string }>;
    url: { raw: string };
  };
}

interface PostmanFolder {
  name: string;
  item: Array<PostmanFolder | PostmanRequestItem>;
}

interface PostmanCollection {
  info: { schema: string };
  item: PostmanFolder[];
}

interface PostmanEnvironment {
  values: Array<{ key: string; value: string }>;
}

interface FlatRequest {
  folder: string;
  name: string;
  method: string;
  path: string;
  testScript: string;
  sendsIdentity: boolean;
}

function isFolder(item: PostmanFolder | PostmanRequestItem): item is PostmanFolder {
  return 'item' in item;
}

/** `{{baseUrl}}/api/firewall/rules?type=ip` -> `/api/firewall/rules`. */
function pathOf(raw: string): string {
  return raw.replace('{{baseUrl}}', '').split('?')[0] ?? '';
}

function flatten(collection: PostmanCollection): FlatRequest[] {
  const requests: FlatRequest[] = [];
  for (const folder of collection.item) {
    for (const item of folder.item) {
      if (isFolder(item)) {
        throw new Error(`Folder "${folder.name}" nests a folder - the test reads one level only`);
      }
      const test = (item.event ?? []).find(event => event.listen === 'test');
      requests.push({
        folder: folder.name,
        name: item.name,
        method: item.request.method,
        path: pathOf(item.request.url.raw),
        testScript: (test?.script.exec ?? []).join('\n'),
        sendsIdentity: item.request.header.some(
          header => header.key === 'X-User-Id' && header.value === '{{userId}}'
        ),
      });
    }
  }
  return requests;
}

/**
 * Every `METHOD /path` the real router registers. The router only closes over its controllers,
 * so empty stand-ins are enough to build it - no handler is ever called.
 */
function registeredRoutes(): string[] {
  const stub = <T>(): T => ({}) as unknown as T;
  const router: Router = createFirewallRoutes(
    stub<IpController>(),
    stub<DomainController>(),
    stub<PortController>(),
    stub<RulesController>()
  );
  const routes: string[] = [];
  for (const layer of router.stack) {
    const route = layer.route as { path: string; methods: Record<string, boolean> } | undefined;
    if (route === undefined) {
      continue;
    }
    for (const method of Object.keys(route.methods)) {
      routes.push(`${method.toUpperCase()} /api/firewall${route.path}`);
    }
  }
  return routes;
}

const rawCollection = readFileSync(COLLECTION_PATH, 'utf8');
const rawEnvironment = readFileSync(ENVIRONMENT_PATH, 'utf8');

describe('docs/postman', () => {
  let collection: PostmanCollection;
  let environment: PostmanEnvironment;
  let requests: FlatRequest[];

  beforeAll(() => {
    collection = JSON.parse(rawCollection) as PostmanCollection;
    environment = JSON.parse(rawEnvironment) as PostmanEnvironment;
    requests = flatten(collection);
  });

  it('is valid JSON using the Postman v2.1 collection schema', () => {
    expect(collection.info.schema).toBe(SCHEMA_V21);
  });

  it('has an environment with exactly baseUrl and userId', () => {
    expect(environment.values.map(entry => entry.key).sort()).toEqual(['baseUrl', 'userId']);
  });

  it('registers at least the routes this test expects (guards the route reader itself)', () => {
    expect(registeredRoutes().length).toBeGreaterThanOrEqual(6);
  });

  it('has a request for every route firewallRoutes registers, plus /health', () => {
    const covered = new Set(requests.map(request => `${request.method} ${request.path}`));
    for (const route of [...registeredRoutes(), 'GET /health']) {
      expect({ route, covered: covered.has(route) }).toEqual({ route, covered: true });
    }
  });

  it('gives every request a test script with pm.test and pm.expect or a status check', () => {
    for (const request of requests) {
      expect({ name: request.name, hasPmTest: request.testScript.includes('pm.test(') }).toEqual({
        name: request.name,
        hasPmTest: true,
      });
      expect({
        name: request.name,
        asserts: /pm\.expect|pm\.response\.to\.have\.status/.test(request.testScript),
      }).toEqual({ name: request.name, asserts: true });
    }
  });

  it('checks 202 and operation_id on every POST / PATCH / DELETE outside the Negative folder', () => {
    const writes = requests.filter(
      request => request.method !== 'GET' && request.folder !== NEGATIVE_FOLDER
    );
    expect(writes.length).toBeGreaterThanOrEqual(5);
    for (const request of writes) {
      expect({
        name: request.name,
        status202: request.testScript.includes('have.status(202)'),
        operationId: request.testScript.includes('operation_id'),
      }).toEqual({ name: request.name, status202: true, operationId: true });
    }
  });

  it('has at least one request that checks a 400 and its code', () => {
    const rejecting = requests.filter(
      request =>
        request.testScript.includes('have.status(400)') && request.testScript.includes('.code')
    );
    expect(rejecting.length).toBeGreaterThanOrEqual(1);
  });

  it('sends X-User-Id: {{userId}} on every /api/firewall request', () => {
    const firewallRequests = requests.filter(request => request.path.startsWith('/api/firewall'));
    expect(firewallRequests.length).toBeGreaterThanOrEqual(6);
    for (const request of firewallRequests) {
      expect({ name: request.name, sendsIdentity: request.sendsIdentity }).toEqual({
        name: request.name,
        sendsIdentity: true,
      });
    }
  });

  it('contains no secret-looking value in either file', () => {
    expect(SECRET_PATTERN.test(rawCollection)).toBe(false);
    expect(SECRET_PATTERN.test(rawEnvironment)).toBe(false);
  });
});
