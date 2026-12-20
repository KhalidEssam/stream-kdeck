import { PolicyLinks } from '../components/policy-links';

const steps = [
  ['Choose your controls', 'With a compatible agent, choose Free controls on your phone for Files, Calculator, playback, volume and trackpad. No account is needed. For an existing license, open Activate License in the desktop tray first, then sign in on your phone with the same account.'],
  ['Find your desktop', 'Keep both devices on the same private Wi-Fi network. Open KDeck Agent from the system tray or menu bar. Allow local network access when prompted. If search fails, choose Show address and enter the address and port on your phone.'],
  ['Scan the code', 'Choose Pair a phone in the agent. Allow camera access on your phone to scan the code. Each code expires in two minutes. If you declined, enable the camera in phone settings or return to the practice deck.'],
  ['Try a control', 'Tap Files to open your home folder. Try playback with a media player open or drag on the trackpad to move the pointer. On macOS, allow KDeck Agent in Privacy & Security under Accessibility for input controls.'],
  ['Keep control of your screen', 'Only pair phones you trust. With a licensed deck, Live can share the screen after desktop approval. Allow screen recording only if you want to share. Choose Stop sharing screen in the desktop tray to end Live. Choose Forget all phones to disconnect every phone and require a new code.'],
  ['If you lose the connection', 'Unlock the desktop, check that KDeck Agent is running and retry. Allow the agent through the firewall on your private network. Guest Wi-Fi and VPNs can block local connections. Keep the firewall on and avoid exposing the port to the internet.'],
];

// Configure these only after installer signatures and a clean pairing run have been verified.
function installer(value?: string) {
  if (!value || !URL.canParse(value)) return;
  const url = new URL(value);
  if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
}

export function SetupClient() {
  const platforms = [
    ['Windows', 'x64', installer(process.env.KDECK_VERIFIED_WINDOWS_URL)],
    ['macOS', 'Intel or Apple silicon', installer(process.env.KDECK_VERIFIED_MAC_URL)],
  ] as const;
  return (
    <main className="setup-page landing-shell split">
      <div>
        <p className="eyebrow">KDeck Agent</p>
        <h1>Pair your phone</h1>
        <p className="summary">Install KDeck Agent on the computer you want to control. To explore without a computer, choose Try a practice deck on your phone.</p>
        <dl className="download-list" id="download">
          {platforms.map(([name, requirement, href]) => (
            <div key={name}>
              <dt>{name}<small>{requirement}</small></dt>
              <dd>{href ? <a className="nav-link" href={href} aria-label={`Download for ${name}`}>Download ↓</a>
                : 'Not available yet'}</dd>
            </div>
          ))}
        </dl>
        <p>Need help? <a className="nav-link" href="mailto:support@kdeck.rwaq.app">Contact support</a></p>
        <PolicyLinks deletion />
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
