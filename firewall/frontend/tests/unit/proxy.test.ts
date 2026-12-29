import {
  getRewrittenUrl,
  isRewrite,
  unstable_doesMiddlewareMatch,
} from 'next/experimental/testing/server';
import { NextRequest, type NextResponse } from 'next/server';
import { TABS } from '@/config/ui';
import { config, proxy } from '@/proxy';

const ORIGIN = 'http://127.0.0.1:3001';

function answerTo(query: string): NextResponse {
  return proxy(new NextRequest(`${ORIGIN}/${query}`, { headers: { host: new URL(ORIGIN).host } }));
}

describe('proxy', () => {
  it.each(['', '?other=1', ...TABS.map(({ key }) => `?tab=${key}`)])(
    'lets "/%s" through',
    query => {
      expect(isRewrite(answerTo(query))).toBe(false);
    }
  );

  it.each([
    '?tab=',
    '?tab',
    '?tab=nope',
    '?tab=rules&tab=api',
    '?tab=rules&tab=rules',
    '?tab=<script>alert(1)</script>',
    '?tab=__proto__',
  ])('answers "/%s" with the not-found page, without the value', query => {
    const { pathname, search } = new URL(getRewrittenUrl(answerTo(query)) ?? '');
    expect(pathname + search).toBe('/_not-found');
  });

  it.each([
    ['/', true],
    ['/?tab=nope', true],
    ['/profile?tab=nope', true],
    ['/settings', true],
    ['/_next/static/chunks/main.js', false],
  ])('runs for %s: %s', (url, runs) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(runs);
  });
});
