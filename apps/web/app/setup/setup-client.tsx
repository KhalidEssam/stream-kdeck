import Link from 'next/link';

const steps = [
  ['Activate the desktop agent', 'Run the installer, then open KDeck from your system tray or menu bar. Enter the license key from your confirmation email.'],
  ['Connect your phone', 'Open the mobile app and sign in. Keep both devices on the same Wi-Fi network so your phone can find the agent.'],
  ['Pair manually if needed', 'Open the agent address window on your desktop. Enter the matching address and port on your phone and tap Connect.'],
  ['Add your first tile', 'Tap + and choose an app. Tap the new tile to launch it, or hold it to see more options.'],
];

export function SetupClient() {
  const platforms = [
    ['Windows', 'Windows 10 or later, x64', process.env.KDECK_WINDOWS_URL],
    ['macOS', 'macOS 12 or later', process.env.KDECK_MAC_URL],
    ['iPhone', 'iOS 16 or later', process.env.KDECK_IOS_URL],
    ['Android', 'Android 10 or later', process.env.KDECK_ANDROID_URL],
  ];
  return (
    <main className="setup-page landing-shell split">
      <div>
        <p className="eyebrow">Downloads</p>
        <h1>Set up KDeck.</h1>
        <p className="summary">You’ll need the desktop agent, the mobile app and a desktop license. Check both devices before buying.</p>
        <dl className="download-list" id="download">
          {platforms.map(([name, requirement, href]) => (
            <div key={name}>
              <dt>{name}<small>{requirement}</small></dt>
              <dd>{href && URL.canParse(href) && new URL(href).protocol === 'https:'
                ? <a className="nav-link" href={href} aria-label={`Download for ${name}`}>Download ↓</a>
                : 'Unavailable'}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div id="install">
        <p className="eyebrow">Pairing guide</p>
        {steps.map(([title, copy], index) => (
          <section className="setup-step" key={title}>
            <span>0{index + 1}</span>
            <div><h2>{title}</h2><p>{copy}</p></div>
          </section>
        ))}
        <Link href="/dashboard/license" className="nav-link">Find your license key →</Link>
      </div>
    </main>
  );
}
