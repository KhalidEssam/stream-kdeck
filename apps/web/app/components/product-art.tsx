import type { ReactNode } from 'react';

const paths = {
  Home: 'M3 10 12 3 21 10V21H15V14H9V21H3Z',
  Live: 'M3 4H21V17H3Z M12 17V21M8 21H16',
  Deck: 'M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z',
  Keyboard: 'M2 5H22V19H2Z M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M9 15h6',
  Mixer: 'M5 3V8M5 13V21M2 9H8M12 3V14M12 18V21M9 15H15M19 3V5M19 10V21M16 6H22',
  Files: 'M2 5H10L12 8H22V20H2Z M2 11H22',
  Terminal: 'M4 6L10 12 4 18M12 18H21',
  Browser: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M2 12H22M12 2Q3 12 12 22Q21 12 12 2',
  Music:
    'M9 17V5L20 3V15M9 10L20 8M9 17A3.5 3 0 1 1 2 17A3.5 3 0 1 1 9 17M20 15A3.5 3 0 1 1 13 15A3.5 3 0 1 1 20 15',
  Notes: 'M4 3H20V15L14 21H4ZM14 21V15H20M8 8H16M8 12H13',
  Editor: 'M7 6L1 12 7 18M17 6L23 12 17 18M14 4L10 20',
  Capture: 'M3 8V3H8M16 3H21V8M21 16V21H16M8 21H3V16M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12',
  Chat: 'M3 4H21V17H10L4 21V17H3ZM8 10H16',
  Focus: 'M14 2 4 14H11L10 22 20 10H13Z',
  gear: 'M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12M9 4L12 2 15 4 19 5 20 9 22 12 20 15 19 19 15 20 12 22 9 20 5 19 4 15 2 12 4 9 5 5Z',
  expand: 'M4 9V4H9M15 4H20V9M4 15V20H9M15 20H20V15',
  sound: 'M3 9H7L13 4V20L7 15H3ZM17 9Q20 12 17 15M20 6Q26 12 20 18',
  mute: 'M3 9H7L13 4V20L7 15H3ZM17 10L22 15M22 10L17 15',
  back: 'M6 5V19M19 5L9 12 19 19Z',
  play: 'M4 5L13 12 4 19ZM16 5V19M21 5V19',
  next: 'M18 5V19M5 5L15 12 5 19Z',
  search: 'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L21 21',
  trackpad: 'M2 4H22V20H2Z M2 15H22M12 15V20',
};
export type Screen = 'Home' | 'Live' | 'Deck';
const lavender = '#baaaff';
const mint = '#64e1bf';
const muted = '#b1afc7';

function icon(name: keyof typeof paths, x: number, y: number, size = 24, color = lavender) {
  return (
    <path
      transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`}
      d={paths[name]}
      fill="none"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function label(value: string, x: number, y: number, size = 16, fill = '#faf9ff', weight = 600) {
  return (
    <text x={x} y={y} fill={fill} fontSize={size} fontWeight={weight} textAnchor="middle">
      {value}
    </text>
  );
}

function keycap(x: number, y: number, w: number, h: number, selected = false) {
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx="15"
      fill={selected ? '#332d4d' : '#21212e'}
      stroke={selected ? '#a991ff' : '#3d3c4d'}
      strokeWidth="1.5"
    />
  );
}

function Home() {
  return (
    <>
      {keycap(16, 119, 328, 249)}
      {icon('expand', 315, 148, 22)}
      {icon('trackpad', 180, 211, 48, muted)}
      {label('Tap to click · Hold to drag', 180, 268, 19)}
      {label('Two fingers to scroll', 180, 294, 16, muted)}
      {keycap(16, 379, 159, 56)}
      {keycap(185, 379, 159, 56)}
      {label('Left click', 96, 414)}
      {label('Right click', 264, 414)}
      {(['Keyboard', 'Deck', 'Mixer'] as const).map((name, i) => (
        <g key={name} transform={`translate(${16 + 112 * i} 446)`}>
          {keycap(0, 0, 104, 84)}
          {icon(name, 52, 29, 26)}
          {label(i === 1 ? 'Apps' : name, 52, 65)}
        </g>
      ))}
      {(['back', 'play', 'next', 'sound', 'mute', 'sound'] as const).map((name, i) => (
        <g key={i} transform={`translate(${16 + (i % 3) * 112} ${542 + Math.floor(i / 3) * 62})`}>
          <rect width="104" height="52" rx="14" fill={i === 1 ? '#6746de' : '#21212e'} />
          {icon(name, 52, 26, 23, 'white')}
          {i === 3 && label('−', 78, 32)}
          {i === 5 && label('+', 78, 32)}
        </g>
      ))}
    </>
  );
}

const tiles = [
  'Files',
  'Terminal',
  'Browser',
  'Music',
  'Notes',
  'Editor',
  'Capture',
  'Chat',
  'Focus',
] as const;
const colors = [
  '#ffbf47',
  '#373748',
  '#4481fc',
  '#f65886',
  '#f5bb54',
  '#3473d6',
  '#7961e9',
  '#33b49a',
  '#ff834f',
];

function Deck() {
  return (
    <>
      <g transform="translate(19 61)">
        <path fill="white" d="M1 2H10V30H1Z" />
        <path fill={lavender} d="M13 13 23 2H34L21 16 34 30H23L13 19Z" />
      </g>
      {label('KDeck', 104, 86, 28, 'white', 800)}
      <circle cx="159" cy="76" r="5" fill={mint} />
      {icon('search', 280, 76, 27, 'white')}
      {label('•••', 325, 82, 18)}
      <rect x="16" y="118" width="328" height="56" rx="17" fill="#1b1b25" />
      <rect x="20" y="122" width="160" height="48" rx="14" fill="#383154" />
      {label('Apps', 100, 153, 20, lavender, 750)}
      {label('Media', 260, 153, 20, muted)}
      {tiles.map((name, i) => (
        <g key={name} transform={`translate(${16 + (i % 3) * 112} ${196 + Math.floor(i / 3) * 122})`}>
          {keycap(0, 0, 104, 112)}
          <rect x="30" y="17" width="44" height="44" rx="13" fill={colors[i]} />
          {icon(name, 52, 39, 27, i === 0 || i === 4 ? '#553417' : 'white')}
          {label(name, 52, 91, 18)}
        </g>
      ))}
      <rect
        x="16"
        y="571"
        width="328"
        height="63"
        rx="14"
        fill="#1b1a29"
        stroke="#74649c"
        strokeDasharray="6 5"
      />
      {label('＋  Add app', 180, 609, 19, lavender)}
    </>
  );
}

function Live() {
  return (
    <>
      {label('Live', 39, 159, 22)}
      {label('■  Stop', 290, 159, 17, '#ff9fae')}
      <g transform="translate(0 191) scale(.3)">
        <Desktop />
      </g>
      {keycap(16, 422, 328, 76)}
      {icon('Keyboard', 60, 460, 29)}
      {icon('expand', 293, 460, 27)}
      {label('Direct touch', 176, 466, 18)}
      {label('Zoom', 44, 557, 17, muted)}
      {label('Fit', 306, 557, 17, lavender)}
      <path stroke="#4b495c" strokeWidth="6" strokeLinecap="round" d="M91 551H257" />
      <circle cx="91" cy="551" r="10" fill={lavender} />
      {label('Follow cursor', 89, 620, 18)}
      <rect x="270" y="596" width="56" height="32" rx="16" fill="#7050e2" />
      <circle cx="310" cy="612" fill="white" r="12" />
    </>
  );
}

export function Phone({ screen, children }: { screen: Screen; children?: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 384 792"
      width="100%"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <rect x="-3" y="173" width="390" height="90" rx="4" fill="#777682" />
      <rect x="1" y="1" width="382" height="790" rx="51" stroke="#93919e" strokeWidth="2" fill="#363541" />
      <rect x="5" y="5" width="374" height="782" rx="47" fill="#030305" />
      <rect x="12" y="12" width="360" height="768" rx="40" fill="#101017" />
      <g transform="translate(12 12)">
        {label('9:41', 49, 30, 16)}
        <circle cx="180" cy="23" r="9" fill="#030305" />
        <path fill="#faf9ff" d="M285 19Q295 11 305 19L295 30Z M311 17h15v12h-15zM327 20h2v6h-2z" />
        {children ?? (
          <>
            {screen !== 'Deck' && (
              <>
                {keycap(16, 54, 50, 50, true)}
                {icon('Live', 41, 79, 26)}
                {label('Studio PC', 129, 75, 21)}
                <path d="M190 66l5 5 5-5" fill="none" stroke={muted} strokeWidth="2" />
                <circle cx="87" cy="95" r="4" fill={mint} />
                {label('Connected · Wi-Fi', 153, 100, 14, mint)}
                {icon('gear', 320, 79, 26, 'white')}
              </>
            )}
            {screen === 'Deck' ? <Deck /> : screen === 'Home' ? <Home /> : <Live />}
            {(['Home', 'Live', 'Deck'] as const).map((name, i) => (
              <g key={name} transform={`translate(${16 + 112 * i} 675)`}>
                {name === screen && keycap(0, 0, 104, 66, true)}
                {icon(name, 52, 21, 24, name === screen ? lavender : muted)}
                {label(name, 52, 54, 16, name === screen ? lavender : muted)}
              </g>
            ))}
          </>
        )}
        <rect x="122" y="755" width="116" height="5" rx="3" fill="#edeafa" />
      </g>
    </svg>
  );
}

function Desktop() {
  return (
    <>
      <image href="/dusk.svg" width="1200" height="675" />
      <rect y="626" width="1200" height="49" fill="#111024" opacity=".94" />
      {icon('Deck', 480, 650, 26, '#7eb5ff')}
      {icon('search', 530, 650, 24, 'white')}
      {icon('Files', 580, 650, 27, '#ffc759')}
      {icon('Browser', 630, 650, 25, '#64e1bf')}
      {icon('Terminal', 680, 650, 24, 'white')}
      <path fill="white" d="M719 638h7v23h-7z" />
      <path fill={lavender} d="M729 647l8-9h9l-11 12 11 11h-9l-8-9z" />
      {label('9:41 AM', 1131, 657, 18)}
      <path d="M471 333l3 46 12-11 9 19 9-5-10-19 16-1z" fill="white" stroke="#171327" strokeWidth="3" />
    </>
  );
}

export function Monitor({ children }: { children?: ReactNode }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 1240 880" width="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="stand" x2="0" y2="1">
          <stop stopColor="#090911" />
          <stop offset="1" stopColor="#54535e" />
        </linearGradient>
      </defs>
      <path d="M540 696H700L713 847H527Z" fill="url(#stand)" />
      <path d="M441 837H799L862 860H378Z" fill="#494959" />
      <path d="M378 860H862V869H378Z" fill="#262530" stroke="#646473" />
      <rect x="2" y="2" width="1236" height="718" rx="28" stroke="#62616d" strokeWidth="4" fill="#12111a" />
      <rect x="10" y="10" width="1220" height="698" rx="19" fill="#030307" />
      <g transform="translate(20 20)">
        {children ?? <Desktop />}
      </g>
    </svg>
  );
}
