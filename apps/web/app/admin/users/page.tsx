import Link from 'next/link';
import { listUsers, parseSearch, type SearchParams } from '@/lib/admin-data';
import { requireStaff } from '@/lib/auth/session';
import { Lookup, Pager, Records, date, label } from '../records';

export const metadata = { title: 'Customers' };

export default async function UsersPage({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const search = parseSearch(await searchParams, 'users');
  const users = await listUsers(search);
  return <>
    <h1>Customers</h1>
    <Lookup search={search} />
    <Records title="Accounts" empty="No accounts found. Try a different email, order or device."
      columns={['Account', 'Role', 'Active / issued', 'Transfers pending', 'Last sign-in']}
      rows={users.map(u => ({
        id: u.id, cells: [
          <Link href={`/admin/users/${u.id}`}>{u.email}</Link>, label(u.role ?? 'customer'),
          `${u.active} / ${u.licenses}`, u.pending, date(u.lastSignInAt),
        ],
      }))} />
    <Pager search={search} matches={users[0]?.matches} />
  </>;
}
