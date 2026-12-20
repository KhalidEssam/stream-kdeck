// Each preset uses the same hardware, but swaps the keys and their legends.
const icons = {
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 10v2a7 7 0 0 0 14 0v-2 M12 19v3 M9 22h6',
  camera: 'M3 5h11q2 0 2 2v10q0 2-2 2H3q-1 0-1-1V6q0-1 1-1Z M16 10l6-4v12l-6-4',
  play: 'M6 3v18l14-9Z',
  layers: 'M2 7l10-5 10 5-10 5Z M2 12l10 5 10-5 M2 17l10 5 10-5',
  wave: 'M2 10v4 M6 6v12 M10 2v20 M14 7v10 M18 5v14 M22 10v4',
  record: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  chat: 'M3 3h18v13H10l-7 5z M8 8h8 M8 12h4',
  cut: 'M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M8 8l13 13 M8 16 21 3',
  terminal: 'M4 5l7 7-7 7 M13 19h8',
  code: 'M7 6l-6 6 6 6 M17 6l6 6-6 6 M14 3l-4 18',
  git: 'M6 3v12 M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M18 9q0 9-9 9',
  send: 'M12 15V2 M6 8l6-6 6 6 M3 14v7h18v-7',
  live: 'M9 8a5 5 0 0 0 0 8 M15 8a5 5 0 0 1 0 8 M6 4a10 10 0 0 0 0 16 M18 4a10 10 0 0 1 0 16 M12 11v2',
  screen: 'M2 4h20v13H2z M12 17v4 M7 21h10',
  mark: 'M5 21V3h15l-4 5 4 5H5',
  undo: 'M8 4 2 10l6 6 M2 10h12q8 0 8 10',
};

export const presets = {
  Streaming: [['live','Go live'],['mic','Mic'],['camera','Camera'],['record','Record'],['layers','Scenes'],['chat','Chat'],['wave','Mixer'],['play','Play']],
  Editing: [['cut','Split'],['mark','Marker'],['undo','Undo'],['play','Play'],['layers','Tracks'],['wave','Audio'],['screen','Preview'],['send','Export']],
  Coding: [['terminal','Terminal'],['code','Editor'],['git','Git'],['play','Run'],['layers','Windows'],['chat','Chat'],['screen','Browser'],['send','Deploy']],
} as const;
export type Preset = keyof typeof presets;

const tones = ['#faf9ff','#61dbbc','#74bfff','#ff858f','#ac9bff','#ffbc7c','#62d8c5','#f0efff'];

export function SignalLines() {
  return (
    <svg className="signal-lines" viewBox="0 0 1100 660" fill="none" aria-hidden="true">
      {Array.from({length: 60}, (_, i) => (
        <path key={i} stroke="currentColor" strokeWidth="1.25" opacity={0.13 + i * 0.007}
          d={`M0 ${470+i*3} C220 ${530-i*10} 265 ${-290+i*20} 540 ${250+i*3} S880 ${-220+i*16} 1160 ${100+i*5}`} />
      ))}
    </svg>
  );
}

// The same SVG provides a full first paint, a reduced-motion still and the Player frames.
export function DeckArt({preset, press = 0, reveal = 1}: {preset: Preset; press?: number; reveal?: number}) {
  return (
    <svg viewBox="0 0 800 580" width="100%" height="100%" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="machined" x2="1" y2="0.32">
          <stop stopColor="#575666"/><stop offset=".05" stopColor="#b5b3c7"/><stop offset=".12" stopColor="#42414e"/>
          <stop offset=".56" stopColor="#24232e"/><stop offset=".9" stopColor="#706e88"/><stop offset="1" stopColor="#252433"/>
        </linearGradient>
        <linearGradient id="bevel" x2=".65" y2="1">
          <stop stopColor="#e8e8f1"/><stop offset=".32" stopColor="#64617a"/><stop offset=".65" stopColor="#343341"/><stop offset="1" stopColor="#9996ae"/>
        </linearGradient>
        <linearGradient id="cap" x2=".25" y2="1">
          <stop stopColor="#343342"/><stop offset="1" stopColor="#1c1d28"/>
        </linearGradient>
        <linearGradient id="active" x2=".3" y2="1">
          <stop stopColor="#9480ff"/><stop offset="1" stopColor="#5e45e0"/>
        </linearGradient>
      </defs>
      <g transform="translate(400 285) rotate(-12) skewX(-5) scale(1 .96) translate(-348 -186)">
        <rect y="15" width="696" height="372" rx="62" fill="url(#machined)" stroke="#88869d"/>
        <path d="M76 380v7 M620 380v7" stroke="#17161e" strokeWidth="5"/>
        <rect x="135" y="-5" width="85" height="10" rx="5" fill="url(#bevel)"/>
        <rect x="234" y="-5" width="85" height="10" rx="5" fill="url(#bevel)"/>
        <rect width="696" height="372" rx="62" fill="#0a0a10" stroke="url(#bevel)" strokeWidth="7"/>
        <rect x="13" y="13" width="670" height="346" rx="50" fill="#13131c" stroke="#23232b"/>
        <rect x="24" y="143" width="20" height="86" rx="10" fill="#050508"/>
        <circle cx="34" cy="157" r="4" fill="#191931"/>
        <g fontFamily="var(--font-body),sans-serif" fill="#faf9ff" fontWeight="700">
          <text x="64" y="57" fontSize="23">KDeck</text>
          <text x="149" y="56" fontSize="16" fill="#bcbacb">/　{preset}</text>
          <circle cx="545" cy="51" r="5" fill="#61dbbc"/>
          <text x="559" y="56" fontSize="16" fill="#cfced9">Connected</text>
          {presets[preset].map(([icon,label],i) => {
            const travel = i === 0 ? press * 6 : 0;
            const progress = Math.max(0, Math.min(1, reveal * 1.7 - i * 0.1));
            return (
              <g key={label} transform={`translate(${61+i%4*146} ${78+Math.floor(i/4)*120})`}>
                <rect width="134" height="110" rx="18" fill={i ? '#0a0a10' : '#382d89'}/>
                <g transform={`translate(0 ${travel})`}>
                  <rect width="134" height="103" rx="17" fill={i ? 'url(#cap)' : 'url(#active)'} stroke={i ? '#484755' : '#b5a5ff'}/>
                  <g opacity={progress} transform={`translate(0 ${(1-progress)*9})`}>
                    <path d={icons[icon]} transform="translate(47 15) scale(1.7)" fill="none" stroke={tones[i]} strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"/>
                    <text x="67" y="83" fontSize="18" textAnchor="middle">{label}</text>
                  </g>
                </g>
              </g>
            );
          })}
          <rect x="276" y="334" width="144" height="5" rx="2.5" fill="#aaa9b6"/>
        </g>
      </g>
    </svg>
  );
}
