import { NextResponse, type NextRequest } from 'next/server';
import { FORBIDDEN_HOST_TEXT, isAllowedHost } from '@/config/hosts';
import { NOT_FOUND_PATH, selectTab, TAB_PARAM } from '@/config/navigation';

/**
 * Two checks before anything else runs, on every page and every server action:
 *
 * - 403 for a host name that is not this computer's.
 * - 404 for a `tab` value that names no tab, on the home page. It has to happen before the page starts: the prepared
 *   part of the page is sent first, with status 200, so `notFound()` in the page comes too late to change the status.
 */
export function proxy(request: NextRequest): NextResponse {
  // Every browser sends `Host`. Without one, the host of the address counts.
  if (!isAllowedHost(request.headers.get('host') ?? request.nextUrl.host)) {
    return new NextResponse(FORBIDDEN_HOST_TEXT, { status: 403 });
  }
  const { pathname, searchParams } = request.nextUrl;
  return pathname === '/' && selectTab(searchParams.getAll(TAB_PARAM)) === undefined
    ? NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url))
    : NextResponse.next();
}

/**
 * Everything but the built files. No `has` or `missing`: no request header may switch the checks off. Next.js reads
 * this at build time: it has to be written out.
 */
export const config = { matcher: '/((?!_next/static/).*)' };
