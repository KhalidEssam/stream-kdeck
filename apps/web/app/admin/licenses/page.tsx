import { listLicenses, parseSearch, type SearchParams } from '@/lib/admin-data';
import { requireStaff } from '@/lib/auth/session';
import { Licenses, Lookup, Pager } from '../records';

export const metadata = { title: 'Licenses' };

export default async function LicensesPage({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const search = parseSearch(await searchParams, 'licenses');
  const rows = await listLicenses(search);
  return <>
    <h1>Licenses</h1>
    <Lookup section="licenses" search={search} />
    <Licenses rows={rows} queue={search.filter === 'pending'} />
    <Pager search={search} matches={rows[0]?.matches} />
  </>;
}
