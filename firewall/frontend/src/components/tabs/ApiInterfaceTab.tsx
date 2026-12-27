import type { ReactElement } from 'react';
import { CONSTANTS } from '@/server/env';

const { API_PATHS } = CONSTANTS;

interface ApiRoute {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly purpose: string;
  readonly example: string;
}

/** Written from `node-service/src/adapters/in/http/`. A test compares it with the router. */
export const API_ROUTES: readonly ApiRoute[] = [
  {
    method: 'GET',
    path: API_PATHS.HEALTH,
    purpose: 'Says that the API answers',
    example: 'Answer: {"status":"ok"}',
  },
  {
    method: 'GET',
    path: API_PATHS.RULES,
    purpose: 'Lists the rules, grouped by type and mode',
    example: 'Optional query: ?type=ip',
  },
  {
    method: 'POST',
    path: API_PATHS.IPS,
    purpose: 'Adds IP rules',
    example: '{"values":["203.0.113.5"],"mode":"blacklist","direction":"src"}',
  },
  {
    method: 'POST',
    path: API_PATHS.DOMAINS,
    purpose: 'Adds domain rules',
    example: '{"values":["example.com"],"mode":"whitelist"}',
  },
  {
    method: 'POST',
    path: API_PATHS.PORTS,
    purpose: 'Adds port rules',
    example: '{"values":[8080],"mode":"blacklist"}',
  },
  {
    method: 'PATCH',
    path: API_PATHS.RULES_STATUS,
    purpose: 'Makes rules active or inactive',
    example: '{"ids":[7],"active":false}',
  },
  {
    method: 'DELETE',
    path: API_PATHS.RULES,
    purpose: 'Deletes rules',
    example: '{"ids":[7]}',
  },
];

const CELL = 'border-b border-slate-200 px-2 py-1 align-top';

export function ApiInterfaceTab(): ReactElement {
  return (
    <>
      <p>
        The routes of the firewall API. Every route under /api/firewall needs the header X-User-Id.
        POST, PATCH and DELETE answer 202: the request is accepted, not yet applied.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <caption className="sr-only">Routes of the API</caption>
          <thead>
            <tr>
              {['Method', 'Path', 'Purpose', 'Example'].map(column => (
                <th key={column} scope="col" className={CELL}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {API_ROUTES.map(({ method, path, purpose, example }) => (
              <tr key={`${method} ${path}`}>
                <td className={CELL}>{method}</td>
                <td className={CELL}>
                  <code>{path}</code>
                </td>
                <td className={CELL}>{purpose}</td>
                {/* On one line: a narrow screen scrolls the table instead of cutting words. */}
                <td className={CELL}>
                  <code className="whitespace-nowrap">{example}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
