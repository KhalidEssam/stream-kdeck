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

// Icon, key label, and the outcome of this sample desktop mapping.
export const presets = {
  Streaming: [
    ['live', 'Go live', 'Stream started', 'OBS sends your current scene to your audience.'],
    ['mic', 'Mic', 'Microphone muted', 'Your viewers still hear the game audio.'],
    ['camera', 'Camera', 'Camera hidden', 'Your webcam disappears from the scene in OBS.'],
    ['record', 'Record', 'Recording started', 'OBS saves a local copy of your session.'],
    ['layers', 'Scenes', 'Scene switched', 'OBS cuts from your starting screen to gameplay.'],
    ['chat', 'Chat', 'Chat opened', 'Your stream chat comes to the front on your desktop.'],
    ['wave', 'Mixer', 'Music turned down', 'The music fades back so your voice comes through.'],
    ['play', 'Play', 'Music playing', 'Your background playlist picks up where you left off.'],
  ],
  Editing: [
    ['cut', 'Split', 'Clip split', 'The clip becomes two pieces at the playhead.'],
    ['mark', 'Marker', 'Marker added', 'A flag marks this frame so you can find it later.'],
    ['undo', 'Undo', 'Last edit undone', 'Your timeline returns to the previous edit.'],
    ['play', 'Play', 'Playback started', 'The timeline plays from the current frame.'],
    ['layers', 'Tracks', 'Track selected', 'Your editor selects the next track in the timeline.'],
    ['wave', 'Audio', 'Audio lowered', 'The selected clip plays back at a lower volume.'],
    ['screen', 'Preview', 'Preview expanded', 'Your video fills the screen for a closer look.'],
    ['send', 'Export', 'Export window opened', 'Choose a format and save your finished video.'],
  ],
  Coding: [
    ['terminal', 'Terminal', 'Terminal opened', 'A command prompt opens inside your editor.'],
    ['code', 'Editor', 'Editor focused', 'Your code editor returns to the foreground.'],
    ['git', 'Git', 'Changes listed', 'Git shows the files you changed in this project.'],
    ['play', 'Run', 'Project running', 'Your editor starts the active run configuration.'],
    ['layers', 'Windows', 'Window switched', 'Your last active window comes back into focus.'],
    ['chat', 'Chat', 'Team chat opened', 'Your messaging app opens on the desktop.'],
    ['screen', 'Browser', 'Browser opened', 'Your browser loads the local development site.'],
    ['send', 'Deploy', 'Deployment started', 'A saved workflow sends your build to staging.'],
  ],
} as const;
export type Preset = keyof typeof presets;

const tones = ['#faf9ff','#61dbbc','#74bfff','#ff858f','#ac9bff','#ffbc7c','#62d8c5','#f0efff'];

// The drawing and the accessible hit areas share a single coordinate system.
export const phoneTransform = 'translate(400 285) rotate(-12) skewX(-5) scale(1 .96) translate(-348 -186)';
export const keyTransform = (index: number) =>
  `translate(${61 + index % 4 * 146} ${78 + Math.floor(index / 4) * 120})`;

function KeyGlyph({ icon, progress }: { icon: keyof typeof icons; progress: number }) {
  const glyph = <path d={icons[icon]} />;
  if (!progress) return glyph;
  switch (icon) {
    case 'mic':
    case 'camera':
      return <>{glyph}<path d="M2 2L22 22" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - progress} /></>;
    case 'record':
      return <>{glyph}<circle cx="12" cy="12" r={6 * progress} stroke="none" fill="currentColor" /></>;
    case 'wave':
      return <>{[4, 8, 10, 5, 7, 3].map((amplitude, i) => {
        const h = amplitude * (1 - progress * 0.65) * (1 + Math.sin(progress * 16 + i) * 0.24);
        return <path key={i} d={`M${2 + i * 4} ${12 - h}v${2 * h}`} />;
      })}</>;
    case 'play':
      return <>
        <g opacity={1 - progress}>{glyph}</g>
        <path opacity={progress} d="M8 5v14M16 5v14" strokeWidth="4" />
      </>;
    case 'cut':
      return <g transform="translate(0 7)">
        <rect x={3 - 3 * progress} width="9" height="10" rx="1.5" />
        <rect x={12 + 3 * progress} width="9" height="10" rx="1.5" />
        <path d="M12 -4v18" opacity={progress} />
      </g>;
    case 'send':
      return <><path d="M3 14v7h18v-7"/><path d="M12 15V2 M6 8l6-6 6 6" transform={`translate(0 ${6 * (1 - progress)})`} /></>;
    case 'screen':
      return <>{glyph}<rect x="5" y="7" width={14 * progress} height="7" fill="currentColor" stroke="none" rx="1" /></>;
    default:
      return <path d={icons[icon]} pathLength="1" strokeDasharray="1" strokeDashoffset={1 - progress} />;
  }
}

export interface DeckFrame {
  preset: Preset;
  selected: number | null;
}

// The same SVG provides a full first paint, a reduced-motion still and the Player frames.
export function DeckArt({ preset, selected, press = 0, reveal = 1, progress = 1 }: DeckFrame & {
  press?: number;
  reveal?: number;
  progress?: number;
}) {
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
      <g transform={phoneTransform}>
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
            const active = i === (selected ?? 0);
            const travel = active ? press * 6 : 0;
            const legend = Math.max(0, Math.min(1, reveal * 1.7 - i * 0.1));
            return (
              <g key={label} transform={keyTransform(i)}>
                <rect width="134" height="110" rx="18" fill={active ? '#382d89' : '#0a0a10'}/>
                <g transform={`translate(0 ${travel})`}>
                  <rect width="134" height="103" rx="17" fill={active ? 'url(#active)' : 'url(#cap)'} stroke={active ? '#b5a5ff' : '#484755'}/>
                  <g opacity={legend} transform={`translate(0 ${(1-legend)*9})`}>
                    <g transform="translate(47 15) scale(1.7)" fill="none" color={active ? '#fff' : tones[i]} stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
                      <KeyGlyph icon={icon} progress={selected === i ? progress : 0} />
                    </g>
                    <text className="deck-legend" x="67" y="83" fontSize="19" textAnchor="middle">{label}</text>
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
