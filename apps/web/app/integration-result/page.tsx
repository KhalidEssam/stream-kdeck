export default async function IntegrationResult({
  searchParams,
}: {
  searchParams: Promise<{ integration_status?: string }>;
}) {
  const completed = (await searchParams).integration_status === 'connected';
  return (
    <main className="status-page">
      <section className="status-card">
        <h1>{completed ? 'Return to KDeck' : 'Connection incomplete'}</h1>
        <p>{completed
          ? 'Close this tab and return to the plugin in KDeck to check its connection.'
          : 'Close this tab and try connecting the plugin again in KDeck.'}</p>
      </section>
    </main>
  );
}
