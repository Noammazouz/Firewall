import { NextResponse, type NextRequest } from 'next/server';
import { NOT_FOUND_PATH, selectTab, TAB_PARAM } from '@/config/navigation';

/**
 * Answers 404 for a `tab` value that names no tab. It has to happen before the page starts: the prepared part of the
 * page is sent first, with status 200, so `notFound()` in the page comes too late to change the status.
 */
export function proxy(request: NextRequest): NextResponse {
  return selectTab(request.nextUrl.searchParams.getAll(TAB_PARAM)) === undefined
    ? NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url))
    : NextResponse.next();
}

/** The home page only, the one page with tabs. Next.js reads this at build time: it has to be written out. */
export const config = { matcher: '/' };
