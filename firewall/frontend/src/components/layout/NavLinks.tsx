import { Suspense, type ReactElement } from 'react';
import { CurrentLinkList } from './CurrentLinkList';
import { LinkList, type LinkListProps } from './LinkList';

/** Links that mark the current page. Until the address is known, the same links without the mark. */
export function NavLinks(props: Omit<LinkListProps, 'current'>): ReactElement {
  return (
    <Suspense fallback={<LinkList {...props} />}>
      <CurrentLinkList {...props} />
    </Suspense>
  );
}
