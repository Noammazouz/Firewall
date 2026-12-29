import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense, type ReactElement } from 'react';
import { MainView } from '@/components/layout/MainView';
import { PageMain } from '@/components/layout/PageMain';
import { TabsBar } from '@/components/layout/TabsBar';
import { Loading } from '@/components/Loading';
import { pageTitle, selectTab, TAB_PARAM } from '@/config/navigation';
import type { Tab } from '@/config/ui';

/** Written out: the generated `PageProps` does not exist in a fresh clone, before the first build. */
interface HomeProps {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

/** `src/proxy.ts` has already answered 404 for a wrong value. If one gets here all the same, no tab is shown for it. */
async function readTab(searchParams: HomeProps['searchParams']): Promise<Tab> {
  return selectTab([(await searchParams)[TAB_PARAM] ?? []].flat()) ?? notFound();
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
      <Suspense
        fallback={
          <PageMain>
            <Loading />
          </PageMain>
        }
      >
        <SelectedTab searchParams={searchParams} />
      </Suspense>
    </>
  );
}
