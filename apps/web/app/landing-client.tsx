import { PurchasePanel, type PurchasePlanOption } from './purchase-panel';
import { DeckPreview } from './components/deck-preview';
import { Monitor, Phone } from './components/product-art';
import { ScreenTour } from './components/screen-tour';
import { SetupTour } from './components/setup-tour';
import { paymentsPaused } from '@/lib/env';
import { windowsStoreUrl } from '@/lib/microsoft-store';
import './product.css';

const questions = [
  [
    'What do I need to get started?',
    'A Windows 10 (version 2004 or later) or Windows 11 x64 PC, an Android phone with a camera and a Google Play testing invitation. Install KDeck on both devices and use the same private Wi-Fi network for your first pairing.',
  ],
  [
    'Why can’t I find KDeck in Google Play?',
    'The Android app is in internal testing. Open your invitation with the Google account that was invited, join the test and select that same account in the Play Store. The Windows app is publicly available.',
  ],
  [
    'Can I use KDeck away from home?',
    'Yes, with a license. Pair locally first, then turn on remote access in the KDeck Agent tray menu. Leave the PC awake, unlocked and online. On your phone, choose your PC under Away from home to connect over mobile data or another network.',
  ],
  [
    'Who can see my screen?',
    'Only pair phones you trust. A phone paired for licensed controls can start Live without another prompt on the PC. Only one phone can view at a time. In the tray menu, choose Stop sharing screen to end a session or Forget all phones to revoke pairing.',
  ],
  [
    'What if my phone can’t find the PC?',
    'Check that KDeck Agent is running in the Windows notification area. Guest networks and VPNs can block discovery. Choose Show address in the agent and enter the address and port on your phone. Generate a new QR code if two minutes have passed.',
  ],
];

function Plans({ plans, currentUserEmail, hasLicense }: LandingProps) {
  return (
    <section className="section" id="pricing">
      <div className="landing-shell">
        <p className="eyebrow">Pricing</p>
        <h2>Start with free controls.</h2>
        <p className="summary">
          The Windows agent is free to install. Both options need access to the Android app, currently by
          invitation.
        </p>
        <div className="plan-grid">
          <div>
            <h3>Free</h3>
            <p>Local control without an account</p>
            <ul>
              <li>Move, click and scroll over Wi-Fi</li>
              <li>Open Files and Calculator</li>
              <li>Control playback and system volume</li>
            </ul>
            <a className="nav-link" href="/setup">
              Set up free controls →
            </a>
          </div>
          <div>
            <h3>Desktop license</h3>
            <p>One-time purchase for one active desktop</p>
            <ul>
              <li>Everything in Free, plus keyboard input</li>
              <li>Custom tiles, workflows and per-app audio</li>
              <li>Live screen viewing and optional remote access</li>
            </ul>
            {hasLicense ? (
              <a href="/dashboard" className="nav-link">
                Manage your license →
              </a>
            ) : paymentsPaused() ? (
              <>
                <p>New purchases are paused. Already licensed?</p>
                <a href="/login" className="nav-link">
                  Sign in to your account →
                </a>
              </>
            ) : (
              <PurchasePanel plans={plans} currentUserEmail={currentUserEmail} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

interface LandingProps {
  hasLicense: boolean;
  plans: PurchasePlanOption[];
  currentUserEmail?: string | null;
}

export function LandingClient(props: LandingProps) {
  return (
    <main className="product">
      <section className="hero">
        <div className="landing-shell hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">Android remote for Windows</p>
            <h1>
              Your PC,
              <br />
              <span>one tap away.</span>
            </h1>
            <p className="summary">
              Turn your phone into a wireless trackpad. With a desktop license, see your PC in Live, launch
              apps and run shortcuts from your own custom deck.
            </p>
            <div className="hero-actions">
              <a href={windowsStoreUrl} className="primary compact">
                <svg width="21" height="21" viewBox="0 0 21 21" fill="currentColor" aria-hidden="true">
                  <path d="M0 0h10v10H0zM11 0h10v10H11zM0 11h10v10H0zM11 11h10v10H11z" />
                </svg>
                Microsoft Store
              </a>
              <a href="#how-it-works" className="secondary">
                <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor" aria-hidden="true">
                  <path d="M2 1L15 9 2 17Z" />
                </svg>
                Setup tour
              </a>
            </div>
            <p className="availability">
              Windows app available now · <a href="/setup#download">Android by invite</a>
            </p>
          </div>
          <div
            className="hardware"
            role="img"
            aria-label="Illustration of an Android phone showing a custom KDeck app grid paired with a Windows PC"
          >
            <div className="pc-art">
              <Monitor />
            </div>
            <div className="phone-art">
              <Phone screen="Deck" />
            </div>
          </div>
        </div>
      </section>
      <ScreenTour />
      <section className="section demo-section">
        <div className="landing-shell split">
          <div>
            <p className="eyebrow">Interactive demo</p>
            <h2>Try a shortcut.</h2>
            <p className="summary">
              Pick a layout and tap a key to see what it does. This demo runs in your browser and leaves your
              PC untouched.
            </p>
            <p className="summary">
              On your own deck, a single key can open your editor, wait for it to load and run a keyboard
              shortcut.
            </p>
            <a href="#pricing" className="nav-link">
              Compare free and licensed controls →
            </a>
          </div>
          <DeckPreview />
        </div>
      </section>
      <SetupTour paused={paymentsPaused()} />
      <Plans {...props} />
      <section id="faq" className="section">
        <div className="landing-shell split">
          <div>
            <p className="eyebrow">FAQ</p>
            <h2>Before you pair.</h2>
            <p className="summary">Need help with a specific step?</p>
            <a className="nav-link" href="/setup#install">
              Open the pairing guide →
            </a>
          </div>
          <div className="features">
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
