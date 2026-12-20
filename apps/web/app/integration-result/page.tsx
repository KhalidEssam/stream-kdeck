export default async function IntegrationResult({
  searchParams,
}: {
  searchParams: Promise<{ incomplete?: string }>;
}) {
  const completed = (await searchParams).incomplete !== '1';
  return (
    <main className="status-page">
      <section className="status-card">
        <h1>{completed ? 'Return to KDeck' : 'Connection incomplete'}</h1>
        <p>{completed
          ? 'Close this tab and return to the plugin in KDeck to check its connection.'
          : 'Return to KDeck to check your connection. Use the same account or disconnect it first to switch accounts.'}</p>
      </section>
    </main>
  );
}
