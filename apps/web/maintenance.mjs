export async function scheduled(_event, env) {
  if (!env.CRON_SECRET) throw new Error('Missing maintenance credentials');
  const response = await env.WORKER_SELF_REFERENCE.fetch(env.NEXT_PUBLIC_SITE_URL + '/api/cron/maintenance?scope=deletion', {
    headers: { Authorization: 'Bearer ' + env.CRON_SECRET },
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Maintenance failed');
  const { deletions } = await response.json();
  if (!Number.isInteger(deletions?.overdue)) throw new Error('Missing deletion health report');
  if (deletions.overdue) throw new Error('Account deletion backlog requires support review');
}
