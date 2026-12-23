import { listSubscriptions, parseSearch, type SearchParams } from '@/lib/admin-data';
import { requireStaff } from '@/lib/auth/session';
import { Subscriptions, Lookup, Pager } from '../records';

export const metadata = { title: 'Subscriptions' };

export default async function SubscriptionsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const search = parseSearch(await searchParams, 'subscriptions');
  const rows = await listSubscriptions(search);
  return <>
    <h1>Subscriptions</h1>
    <Lookup section="subscriptions" search={search} />
    <Subscriptions rows={rows} />
    <Pager search={search} matches={rows[0]?.matches} />
  </>;
}
