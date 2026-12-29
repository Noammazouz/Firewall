'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactElement } from 'react';
import { currentHref, TAB_PARAM } from '@/config/navigation';
import { LinkList, type LinkListProps } from './LinkList';

/**
 * A client component because the Navbar and the footer are in the root layout: a layout gets no search
 * parameters and does not render again on navigation, so only the browser knows the current tab there.
 */
export function CurrentLinkList(props: Omit<LinkListProps, 'current'>): ReactElement {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return <LinkList {...props} current={currentHref(pathname, searchParams.getAll(TAB_PARAM))} />;
}
