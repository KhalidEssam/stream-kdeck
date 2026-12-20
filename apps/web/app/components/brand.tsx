import Link from 'next/link';

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="KDeck home">
      <svg width="34" height="32" viewBox="0 0 34 32" aria-hidden="true">
        <path fill="currentColor" d="M1 2H10V30H1Z" />
        <path fill="var(--accent-strong)" d="M13 13 23 2H34L21 16 34 30H23L13 19Z" />
      </svg>
      KDeck
    </Link>
  );
}
