import { PolicyLinks } from '../components/policy-links';
import { windowsStoreAvailable, windowsStoreUrl } from '@/lib/microsoft-store';

const steps = [
  ['Choose your controls', 'Choose Free controls on your phone for Files, Calculator, playback, volume and trackpad. No account is needed. For an existing license, open Activate License in the desktop tray first, then sign in on your phone with the same account.'],
  ['Find your desktop', 'Keep both devices on the same private Wi-Fi network. Open KDeck Agent from the system tray or menu bar. Allow local network access when prompted. If search fails, choose Show address and enter the address and port on your phone.'],
  ['Scan the code', 'Choose Pair a phone in the agent. Allow camera access on your phone to scan the code. Each code expires in two minutes. If you declined, enable the camera in phone settings or return to the practice deck.'],
  ['Try a control', 'Tap Files to open your home folder. Try playback with a media player open or drag on the trackpad to move the pointer. On macOS, allow KDeck Agent in Privacy & Security under Accessibility for input controls.'],
  ['Keep control of your screen', 'Only pair phones you trust. A phone paired for licensed controls can start Live without a new prompt on your computer. Choose Stop sharing screen in the desktop tray to end Live. Choose Forget all phones to disconnect every phone and require a new code.'],
  ['Connect away from home', 'With a license, enable remote access in the tray after pairing. Keep the PC awake, unlocked and online. On your phone, switch to mobile data and select your PC under Away from home. You can turn off remote access from the tray at any time.'],
  ['If you lose the connection', 'Unlock the desktop, check that KDeck Agent is running and retry. Allow the agent through the firewall on your private network. Guest Wi-Fi and VPNs can block local connections. Keep the firewall on and avoid exposing the port to the internet.'],
];

// Configure these only after installer signatures and a clean pairing run have been verified.
function installer(value?: string) {
  if (!value || !URL.canParse(value)) return;
  const url = new URL(value);
  if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
}

export async function SetupGuide({ standalone = false }: { standalone?: boolean }) {
  const storeAvailable = await windowsStoreAvailable();
  const mac = installer(process.env.KDECK_VERIFIED_MAC_URL);
  return (
    <main className="setup-page landing-shell split">
      <div>
        <p className="eyebrow">KDeck Agent</p>
        <h1>Pair your phone</h1>
        <p className="summary">Install KDeck Agent on the computer you want to control. You’ll also need the KDeck Android app, currently available to invited testers.</p>
        <dl className="download-list" id="download">
          <div>
            <dt>Windows<small>10 version 2004 or later · x64</small></dt>
            <dd>{storeAvailable
              ? <a className="nav-link" href={windowsStoreUrl}>Get it from Microsoft Store →</a>
              : 'Not yet available on Microsoft Store'}</dd>
          </div>
          <div>
            <dt>Android<small>Invited testers only</small></dt>
            <dd>Open your invitation and join the test. Use the same Google account in the Play Store.</dd>
          </div>
          <div>
            <dt>macOS<small>Intel or Apple silicon</small></dt>
            <dd>{mac ? <a className="nav-link" href={mac} aria-label="Download for macOS">Download ↓</a>
              : 'Not available yet'}</dd>
          </div>
        </dl>
        <p>Need help? <a className="nav-link" href="mailto:support@kdeck.rwaq.app">Contact support</a></p>
        {standalone && <PolicyLinks deletion />}
      </div>
      <div id="install">
        <p className="eyebrow">Pairing guide</p>
        {steps.map(([title, copy], index) => (
          <section className="setup-step" key={title}>
            <span>0{index + 1}</span>
            <div><h2>{title}</h2><p>{copy}</p></div>
          </section>
        ))}
      </div>
    </main>
  );
}
