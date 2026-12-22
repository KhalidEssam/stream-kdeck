import { Monitor, Phone } from './product-art';

export const framesPerStep = 150;
export const fps = 30;
export const chapters = [
  'Choose your controls',
  'Install the Windows agent',
  'Get the Android app',
  'Pair over Wi-Fi',
  'Happy hacking!',
] as const;

function Mark({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-48" y="-48" width="96" height="96" rx="23" fill="#6546de" />
      <path fill="white" d="M-27-24H-11V24H-27Z M-6-5 12-24H30L8 0 30 24H12L-6 5Z" />
    </g>
  );
}

function Scan({ progress }: { progress: number }) {
  return (
    <g>
      <rect x="-80" y="-80" width="160" height="160" rx="12" fill="#fff" />
      {[
        [0, 0],
        [83, 0],
        [0, 83],
      ].map(([x, y]) => (
        <g key={x + y * 2} transform={`translate(${x - 65} ${y - 65})`}>
          <path fill="#12121b" fillRule="evenodd" d="M0 0H47V47H0ZM8 8V39H39V8ZM15 15H32V32H15Z" />
        </g>
      ))}
      <path
        stroke="#12121b"
        strokeWidth="10"
        fill="none"
        d="M-60-4h18v11h13m22-68v26h10v24h16v17h26v-10h19M-6 63V30H9V18H30V32H55V18M19 64V51H44V42M55 59h10M7-61v10M-9 8v8"
      />
      <path stroke="#6847e7" strokeWidth="8" strokeLinecap="round" d={`M-92 ${progress * 138 - 69}h184`} />
    </g>
  );
}

function Install({ mobile, progress }: { mobile?: boolean; progress: number }) {
  return (
    <g textAnchor="middle">
      <text y="-97" fontSize="32" fontWeight="650" fill="#ded9ff">
        {mobile ? 'Google Play' : 'Microsoft Store'}
      </text>
      <Mark x={0} y={-20} />
      <text y="79" fill="white" fontWeight="750" fontSize="40">
        KDeck
      </text>
      <rect x="-122" y="110" width="244" height="53" rx="24" fill="#37314f" />
      <rect x="-122" y="110" width={244 * progress} height="53" rx="24" fill="#6848dd" />
      <text y="146" fill="white" fontWeight="700" fontSize="27">
        {progress === 1 ? 'Installed' : progress > 0 ? 'Installing' : 'Install'}
      </text>
    </g>
  );
}

// The same art serves as a still for readers who step through without playback.
export function SetupScene({
  step,
  enter = 1,
  progress = 1,
  finish = 1,
}: {
  step: number;
  enter?: number;
  progress?: number;
  finish?: number;
}) {
  const pair = step === 3;
  return (
    <div className="scene-art" aria-hidden="true" style={{ transform: `translateY(${(1 - enter) * 16}px)` }}>
      {step === 0 && (
        <svg width="100%" viewBox="0 0 800 500" textAnchor="middle" fill="#faf9ff">
          <g transform={`translate(193 244) rotate(${-6 + progress * 3})`}>
            <rect
              x="-134"
              y="-146"
              width="268"
              height="292"
              rx="32"
              fill="#21212e"
              stroke="#595769"
              strokeWidth="2"
            />
            <path
              transform="translate(0 -44)"
              stroke="#c3b6ff"
              strokeWidth="8"
              fill="none"
              strokeLinejoin="round"
              d="M-49-36H49V36H-49ZM-49 12H49M0 12V36"
            />
            <text y="57" fontSize="37" fontWeight="750">
              Free
            </text>
            <text y="98" fontSize="26" fill="#ccc9dd">
              Local controls
            </text>
          </g>
          <g transform={`translate(564 ${248 - 16 * progress}) rotate(${6 - progress * 4})`}>
            <rect
              x="-170"
              y="-164"
              width="340"
              height="328"
              rx="32"
              fill="#332d4d"
              stroke="#b4a2ff"
              strokeWidth="3"
            />
            <path
              fill="none"
              stroke="#c6bbff"
              strokeWidth="10"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M-8-44a35 35 0 1 1 0-1M-8-45H66V-20M40-45V-25"
            />
            <text y="57" fontSize="37" fontWeight="750">
              License
            </text>
            <text y="98" fontSize="26" fill="#ded9ff">
              Live + custom deck
            </text>
            <g opacity={finish}>
              <circle cx="142" cy="-141" r={37 * finish} fill="#64e1bf" />
              <path d="M126-140l11 11 21-25" fill="none" stroke="#112124" strokeWidth="7" />
            </g>
          </g>
        </svg>
      )}
      {step === 1 && (
        <>
          <div style={{ position: 'absolute', width: '78%', left: '11%', top: '6%' }}>
            <Monitor />
          </div>
          <svg viewBox="0 0 800 500" style={{ position: 'relative' }} width="100%">
            <rect x="99" y="40" width="602" height="339" fill="#141420" />
            <g transform="translate(400 190)">
              <Install progress={progress} />
            </g>
          </svg>
        </>
      )}
      {step === 2 && (
        <div style={{ width: '29%', position: 'absolute', left: '35.5%', top: '2%' }}>
          <Phone screen="Home">
            <g transform="translate(180 338)">
              <Install mobile progress={progress} />
            </g>
          </Phone>
        </div>
      )}
      {step >= 3 && (
        <>
          <div style={{ position: 'absolute', width: '77%', top: '8%', left: '4%' }}>
            <Monitor />
          </div>
          <svg width="100%" viewBox="0 0 800 500" style={{ position: 'absolute', inset: 0 }}>
            {pair ? (
              <g transform="translate(305 198)">
                <Scan progress={progress} />
              </g>
            ) : (
              <g opacity={finish} transform={`translate(140 ${105 + 24 * (1 - finish)})`}>
                <rect width="346" height="200" rx="15" fill="#15141f" stroke="#6b6684" strokeWidth="2" />
                <circle cx="24" cy="20" r="5" fill="#63dbbe" />
                <text x="41" y="27" fill="white" fontSize="21">
                  Terminal
                </text>
                <text x="26" y="122" fill="#8ff3cf" fontSize="31" fontFamily="monospace">
                  &gt; Happy hacking!
                </text>
              </g>
            )}
          </svg>
          <div
            style={{
              position: 'absolute',
              width: '25%',
              left: pair ? 62 - 16 * progress + 21 * finish + '%' : '67%',
              top: '13%',
            }}
          >
            <Phone screen="Deck">
              {pair ? (
                <g textAnchor="middle">
                  <text x="180" y="180" fontSize="40" fill="white">
                    Pair a phone
                  </text>
                  <g transform="translate(180 350) scale(1.45)">
                    <Scan progress={progress} />
                  </g>
                  <text x="180" y="565" fontSize="40" fontWeight="700" fill="#64e1bf">
                    {finish > 0.5 ? 'Connected' : 'Scanning'}
                  </text>
                </g>
              ) : null}
            </Phone>
            {!pair && (
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '34%',
                  width: 10 + progress * 28 + '%',
                  aspectRatio: 1,
                  borderRadius: '50%',
                  border: '4px solid white',
                  background: '#c8baff55',
                  transform: 'translate(-50%,-50%)',
                  opacity: progress > 0 ? 1 - finish : 0,
                }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
