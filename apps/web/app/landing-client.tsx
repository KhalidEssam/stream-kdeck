import { PurchasePanel, type PurchasePlanOption } from './purchase-panel';
import { DeckPreview } from './components/deck-preview';
import { paymentsPaused } from '@/lib/env';

const features = [
  ['Launch apps', 'Open your editor, browser or game directly from a tile. Pick an app from your desktop and give it a name and icon.'],
  ['Run workflows', 'Combine shortcuts, scripts and app launches in sequence. Add a delay when the next step needs to wait for a window to open.'],
  ['Control your audio', 'Adjust the system volume on macOS or mix individual app volumes on Windows from the Media tab.'],
  ['Work with text', 'Send your clipboard to an AI tool. Read the result on your phone, copy it or paste it into the active window.'],
];

export function LandingClient({ plans, currentUserEmail, hasLicense }: {
  hasLicense: boolean;
  plans: PurchasePlanOption[];
  currentUserEmail?: string | null;
}) {
  return (
    <main>
      <section className="hero">
        <div className="landing-shell hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">Mobile control deck</p>
            <h1>Your desktop,<br/><span>one tap away.</span></h1>
            <p className="summary">Turn your phone into a custom control deck. Launch apps, run shortcuts and mix audio without leaving your desktop window.</p>
            <div className="hero-actions">
              <a href={hasLicense ? '/dashboard' : '#pricing'} className="primary compact">{hasLicense ? 'Open dashboard' : 'Get KDeck'} <span aria-hidden="true">→</span></a>
              <a href="/setup" className="secondary">Setup guide</a>
            </div>
          </div>
          <DeckPreview />
        </div>
      </section>
      <section id="features" className="section">
        <div className="landing-shell split">
          <div>
            <p className="eyebrow">Features</p>
            <h2>Build your own deck.</h2>
            <p className="summary">Start with the actions you use most. Pin a favorite, rearrange tiles or change your layout as you go.</p>
            <a href="/setup#install" className="nav-link">How to pair your devices →</a>
          </div>
          <div className="features">
            {features.map(([title, description], index) => (
              <details key={title} open={index === 0}>
                <summary>{title}</summary>
                <p>{description}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="section" id="pricing">
        <div className="landing-shell split">
          <div>
            <p className="eyebrow">Pricing</p>
            <h2>One desktop license.</h2>
            <p className="summary">Pay once to pair your phone, build tiles and run workflows. Add an AI subscription only if you need more calls.</p>
            <a className="nav-link" href="/setup">Check device availability →</a>
          </div>
          {hasLicense ? (
            <div>
              <h2>Already licensed</h2>
              <p className="summary">Manage your key and optional AI Pro subscription in your dashboard.</p>
              <a href="/dashboard/upgrade" className="primary compact">View AI Pro plans →</a>
            </div>
          ) : paymentsPaused() ? (
            <div className="panel checkout-v2">
              <div className="cv2-step">
                <div className="cv2-base-top">
                  <span className="cv2-base-name">Desktop license</span>
                  <span className="cv2-base-price">{plans.find(plan => plan.id === 'desktop_license')?.price}</span>
                </div>
                <p className="summary">Purchases are temporarily paused. Already have a license?</p>
                <a href="/login" className="nav-link">Sign in to your account →</a>
              </div>
            </div>
          ) : <PurchasePanel plans={plans} currentUserEmail={currentUserEmail} />}
        </div>
      </section>
    </main>
  );
}
