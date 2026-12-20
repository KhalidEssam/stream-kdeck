interface SuccessPageProps {
  searchParams: Promise<{
    provisioned?: string;
  }>;
}

export default async function CheckoutSuccessPage({ searchParams }: SuccessPageProps) {
  const params = await searchParams;
  const provisioned = params.provisioned === 'created' || params.provisioned === 'already_processed';

  return (
    <main className="status-page">
      <section className="status-card">
        <h1>{provisioned ? 'License ready' : 'Payment received'}</h1>
        <p>
          {provisioned
            ? 'Your KDeck license has been provisioned. Check your email for the activation key.'
            : 'We’ll email your license key as soon as Paymob confirms your payment.'}
        </p>
        <a className="nav-link" href="/setup">
          Set up KDeck →
        </a>
      </section>
    </main>
  );
}
