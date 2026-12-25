import type { Metadata } from 'next';
import { Suspense, type ReactElement } from 'react';
import { MainView } from '@/components/layout/MainView';
import { PageMain } from '@/components/layout/PageMain';
import { TabsBar } from '@/components/layout/TabsBar';
import { pageTitle, selectTab, TAB_PARAM } from '@/config/navigation';
import type { Tab } from '@/config/ui';

/** Written out: the generated `PageProps` does not exist in a fresh clone, before the first build. */
interface HomeProps {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

async function readTab(searchParams: HomeProps['searchParams']): Promise<Tab> {
  return selectTab([(await searchParams)[TAB_PARAM] ?? []].flat());
}

export async function generateMetadata({ searchParams }: HomeProps): Promise<Metadata> {
  return { title: pageTitle((await readTab(searchParams)).label) };
}

async function SelectedTab({ searchParams }: HomeProps): Promise<ReactElement> {
  return <MainView tab={await readTab(searchParams)} />;
}

/** The tabs bar is outside `Suspense`: it stays on the page, and keeps the keyboard focus, when the tab changes. */
export default function Home({ searchParams }: HomeProps): ReactElement {
  return (
    <>
      <TabsBar />
      <Suspense fallback={<PageMain />}>
        <SelectedTab searchParams={searchParams} />
      </Suspense>
    </>
  );
}
