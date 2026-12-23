import Link from 'next/link';
import { filters, pageSize, type Search, type AdminLicenseRow, type AdminSubscriptionRow } from '@/lib/admin-data';
import type { ReactNode } from 'react';
import styles from './admin.module.css';

const labels: Record<string, string> = {
  unused: 'Awaiting activation', pending: 'Transfer requested', past_due: 'Payment overdue',
  desktop_license: 'Desktop', ai_pro_monthly: 'AI Pro monthly', ai_pro_yearly: 'AI Pro yearly',
};
export const label = (value: string) => labels[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
export const date = (value: string | null, time = false) => value ?
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: time ? 'short' : undefined, timeZone: 'UTC' }).format(new Date(value)) : '—';

export function Status({ value }: { value: string }) {
  return <span className={styles.status} data-state={value}>{label(value)}</span>;
}

export function Lookup({ section = 'users', search }: { section?: keyof typeof filters; search?: Search }) {
  const hint = section === 'subscriptions' ? 'Email, order or subscription reference' :
    section === 'licenses' ? 'Email, device, order or license ID' : 'Email, device, order or account ID';
  const destination = '/admin/' + section;
  return <form className={styles.search} role="search" action={destination} key={JSON.stringify(search)}>
    <label>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
      </svg>
      <input type="search" aria-label={hint} autoComplete="off" name="q" defaultValue={search?.q} placeholder={hint} maxLength={320} />
    </label>
    {search && <select aria-label={section === 'users' ? 'Account type' : 'Status'} name="filter" defaultValue={search.filter}>
      <option value="">{section === 'users' ? 'All accounts' : 'All statuses'}</option>
      {filters[section].map(f => <option key={f} value={f}>{label(f)}</option>)}
    </select>}
    <button type="submit" className="primary compact">{search ? 'Search' : 'Find customer'}</button>
    {(search?.q || search?.filter) && <Link href={destination}>Clear</Link>}
  </form>;
}

export function Pager({ search, matches }: { search: Search; matches?: number }) {
  const { q, filter, page } = search;
  const href = (n: number) => '?' + new URLSearchParams({ q, filter, page: String(n) });
  if (!matches && page === 1) return null;
  return <nav aria-label="Results pages" className={styles.pager}>
    <span>{matches ? `${(page-1)*pageSize+1}–${Math.min(page*pageSize,matches)} of ${matches}` : 'No more results'}</span>
    {page > 2 && <Link href={href(1)}>First</Link>}
    {page > 1 && <Link rel="prev" href={href(page-1)}>Previous</Link>}
    {matches && page * pageSize < matches ? <Link rel="next" href={href(page+1)}>Next →</Link> : null}
  </nav>;
}

export function Records({ title, columns, rows, empty }: {
  title: string; columns: string[]; rows: { id: string; cells: ReactNode[] }[]; empty: string;
}) {
  if (!rows.length) return <p className={styles.empty}>{empty}</p>;
  return <table aria-label={title} className={styles.records}>
    <thead><tr>{columns.map(col => <th key={col} scope="col">{col}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}>
      {row.cells.map((cell,i) => <td key={columns[i]} data-label={columns[i]}>{cell}</td>)}
    </tr>)}</tbody>
  </table>;
}

export function Licenses({ rows, profile = false, queue = false }: {
  rows: AdminLicenseRow[]; profile?: boolean; queue?: boolean;
}) {
  return <Records title="Licenses" empty="No licenses found."
    columns={[profile ? 'License' : 'Customer', 'Status', 'Device', queue ? 'Requested (UTC)' : 'Issued', 'License details']}
    rows={rows.map(l => ({
      id: l.id,
      cells: [
        profile ? label(l.planId) : <Link href={`/admin/users/${l.userId}`}>{l.email}</Link>,
        <Status value={l.pending ? 'pending' : l.status} />,
        l.deviceName?.trim() || (l.status === 'active' ? 'Unnamed PC' : '—'),
        queue ? date(l.pending,true) : date(l.createdAt),
        <Link href={`/admin/licenses/${l.id}`}>{queue ? 'Review' : l.paymobOrderId ? '#' + l.paymobOrderId : l.id.slice(0,8)} →</Link>,
      ],
    }))} />;
}

export function Subscriptions({ rows, profile = false }: { rows: AdminSubscriptionRow[]; profile?: boolean }) {
  return <Records title="Subscriptions" empty="No subscriptions found."
    columns={[profile ? 'Plan' : 'Customer', 'Status', 'Period end', 'Credits left', 'Subscription', 'Order']}
    rows={rows.map(s => ({
      id: s.id,
      cells: [
        profile ? 'AI Pro' : <Link href={`/admin/users/${s.userId}`}>{s.email}</Link>,
        <Status value={s.status} />, date(s.currentPeriodEnd), s.creditsRemaining,
        s.paymobSubscriptionId ?? '—', s.paymobOrderId ?? '—',
      ],
    }))} />;
}
