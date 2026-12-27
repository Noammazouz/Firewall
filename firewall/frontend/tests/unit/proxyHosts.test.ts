import {
  isRewrite,
  unstable_doesMiddlewareMatch,
  unstable_getResponseFromNextConfig,
} from 'next/experimental/testing/server';
import { NextRequest, type NextResponse } from 'next/server';
import nextConfig from '../../next.config';
import { config, proxy } from '@/proxy';

function answerTo(host: string, path = '/'): NextResponse {
  return proxy(new NextRequest(`http://127.0.0.1:3001${path}`, { headers: { host } }));
}

describe('the host check', () => {
  it.each(['127.0.0.1:3001', 'localhost:3001', 'LOCALHOST', '127.0.0.1', 'localhost:9'])(
    'lets %s through',
    host => {
      const response = answerTo(host);
      expect(response.status).toBe(200);
      expect(isRewrite(response)).toBe(false);
    }
  );

  it.each([
    'evil.test',
    'evil.test:3001',
    '127.0.0.1.evil.test',
    'localhost.evil.test',
    'localhost.evil.test:3001',
    'evillocalhost',
    'localhost.',
    'localhost:3001.evil.test',
    'evil.test:localhost',
    '[::1]:3001',
    '0.0.0.0:3001',
    '',
  ])('refuses "%s", without naming it', async host => {
    for (const path of ['/', '/profile', '/?tab=nope', '/rules']) {
      const response = answerTo(host, path);
      expect(response.status).toBe(403);
      expect(isRewrite(response)).toBe(false);
      expect(await response.text()).toBe('This host name is not allowed.');
    }
  });

  it.each(['/', '/?tab=rules', '/profile', '/settings', '/nope', '/_next/image', '/favicon.ico'])(
    'runs for %s, whatever the request headers say',
    url => {
      for (const headers of [{}, { 'next-action': 'x', purpose: 'prefetch', rsc: '1' }]) {
        expect(unstable_doesMiddlewareMatch({ config, url, headers })).toBe(true);
      }
    }
  );

  it('has no condition that a request could use to switch it off', () => {
    expect(config).toEqual({ matcher: '/((?!_next/static/).*)' });
  });
});

describe('the framing headers', () => {
  it.each(['/', '/profile', '/settings', '/?tab=nope', '/_not-found', '/no/such/page'])(
    'are sent with %s',
    async path => {
      const { headers } = await unstable_getResponseFromNextConfig({
        url: `http://127.0.0.1:3001${path}`,
        nextConfig,
      });
      expect(headers.get('x-frame-options')).toBe('DENY');
      expect(headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    }
  );
});

it('refuses a request without a host header, even for a local address', () => {
  expect(proxy(new NextRequest('http://127.0.0.1:3001/')).status).toBe(403);
});
