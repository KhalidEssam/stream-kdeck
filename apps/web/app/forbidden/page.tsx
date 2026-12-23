import Link from 'next/link';

export default function ForbiddenPage() {
  return (
    <main className="status-page">
      <section className="status-card">
        <p className="eyebrow">403</p>
        <h1>Access denied</h1>
        <p>Your current sign-in doesn’t have access to this page. Platform settings require an owner account.</p>
        <Link className="primary compact" href="/admin/login">Sign in with a staff account</Link>
        <div><Link className="nav-link" href="/dashboard">Back to dashboard</Link></div>
      </section>
    </main>
  );
}
