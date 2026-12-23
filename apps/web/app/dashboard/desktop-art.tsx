import { Monitor, Phone } from '../components/product-art';
import styles from './dashboard.module.css';

export function DesktopArt({ active }: { active: boolean }) {
  return (
    <div className={styles.art} aria-hidden="true">
      <div className={styles.monitor}>
        <Monitor>
          <rect width="1200" height="675" rx="8" fill="var(--panel)" />
          <svg width="1200" height="675" viewBox="0 0 1200 675" fill="none">
            {Array.from({ length: 13 }, (_, i) => (
              <path key={i} className={styles.signal} pathLength="1"
                d={`M0 ${240 + i * 19} C390 ${640 - i * 36} 670 ${-170 + i * 52} 1200 ${395 - i * 12}`}
                stroke="var(--accent-strong)" strokeWidth={i === 6 ? 5 : 2}
                opacity={i === 6 ? 0.9 : 0.36} style={{ animationDelay: `${i * 35}ms` }} />
            ))}
            <g transform="translate(425 220)">
              <rect width="230" height="230" rx="54" fill="var(--background)" stroke="var(--line-strong)" strokeWidth="4" />
              <g transform="translate(39 43) scale(4.5)">
                <path fill="var(--foreground)" d="M1 2H10V30H1Z" />
                <path fill="var(--accent-strong)" d="M13 13 23 2H34L21 16 34 30H23L13 19Z" />
              </g>
              {active && <g className={styles.scanner} stroke="var(--accent-strong)" strokeWidth="9" strokeLinecap="round">
                <path d="M-26 36V-26H36 M194-26H256V36 M256 194V256H194 M36 256H-26V194" />
                <path className={styles.beam} d="M-12 115H242" />
              </g>}
              {active && <g className={styles.check}>
                <circle cx="212" cy="209" r="48" fill="var(--success)" stroke="var(--panel)" strokeWidth="9" />
                <path d="M192 210l14 14 26-31" stroke="var(--background)" strokeWidth="10" strokeLinecap="round" />
              </g>}
            </g>
          </svg>
        </Monitor>
      </div>
      <div className={styles.phone}><Phone screen="Deck" /></div>
    </div>
  );
}
