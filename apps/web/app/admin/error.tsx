'use client';

export default function StaffError({ reset }: { reset: () => void }) {
  return <section>
    <h1>Unable to load staff records</h1>
    <p role="alert">Check your connection and try again.</p>
    <button type="button" className="secondary" onClick={reset}>Try again</button>
  </section>;
}
