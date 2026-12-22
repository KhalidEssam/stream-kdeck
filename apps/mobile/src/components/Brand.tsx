import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ink } from '../theme';

export function Brand({ size = 24, markOnly = false }: { size?: number; markOnly?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Svg width={size} height={size} viewBox="0 0 34 32">
        <Path fill={ink.text} d="M1 2H10V30H1Z"/>
        <Path fill={ink.lavender} d="M13 13 23 2H34L21 16 34 30H23L13 19Z"/>
      </Svg>
      {!markOnly && <Text style={{ color: ink.text, fontWeight: '800', letterSpacing: -0.8, fontSize: size }}>KDeck</Text>}
    </View>
  );
}

export function SignalArt() {
  return (
    <Svg width="100%" height={96} viewBox="0 0 360 96" preserveAspectRatio="none" accessible={false}>
      {Array.from({length: 22}, (_, n) => (
        <Path key={n} d={`M0 ${53+n} C96 ${98-n*6} 84 ${-61+n*8} 180 46 S280 ${8+n*5} 360 ${25+n}`}
          fill="none" stroke={ink.lavender} strokeOpacity={0.28 + n * 0.025}/>
      ))}
    </Svg>
  );
}

const paths = {
  home: 'M3 10l9-7 9 7v11h-6v-7H9v7H3z',
  folder: 'M3 6V4h7l2 3h9v13H3V6Z M3 10h18',
  calculator: 'M5 2h14v20H5Z M8 6h8 M9 11h.1 M15 11h.1 M9 15h.1 M15 15h.1 M9 18h.1 M15 18h.1',
  previous: 'M5 5v14 M19 5 8 12l11 7z',
  next: 'M19 5v14 M5 5l11 7-11 7z',
  playback: 'M3 5v14l10-7z M16 5v14 M21 5v14',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m0-5-5 5',
  quieter: 'M3 9h4l5-4v14l-5-4H3z M16 12h6',
  louder: 'M3 9h4l5-4v14l-5-4H3z M16 12h6m-3-3v6',
  touch: 'M9 10a5 5 0 1 1 7-1 M10 14V6a1.6 1.6 0 0 1 3.2 0v5l5.5 1.5a2 2 0 0 1 1.4 2.4L19 21H9l-5-6a1.8 1.8 0 0 1 2.5-2.5L10 15',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z M16 16l5 5',
  close: 'M6 6l12 12M18 6 6 18',
  apps: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  ai: 'M10 4Q11 12 18 13Q11 14 10 22Q9 14 2 13Q9 12 10 4Z M19 2v6m-3-3h6',
  media: 'M3 10v4 M7.5 6v12 M12 2v20 M16.5 7v10 M21 10v4',
  more: 'M4 12h1 M11.5 12h1 M19 12h1',
  plugins: 'M6 4v5m6-5v5M4 9h10v3a5 5 0 0 1-10 0z M9 17v1a3 3 0 0 0 6 0v-2a3 3 0 0 1 6 0v2',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  play: 'M6 4l13 8-13 8z',
  pin: 'M14 3l7 7-4 1-4 5v4l-9-9h4l5-4z M8 16l-5 5',
  trackpad: 'M4 3h16v18H4Z M4 15h16 M12 15v6',
  settings: 'M3 6h4m4 0h10M3 18h10m4 0h4 M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  keyboard: 'M2 5h20v14H2Z M6 9h.2m4 0h.2m4 0h.2m4 0h.2 M6 12h.2m4 0h.2m4 0h.2m4 0h.2 M8 15h8',
  expand: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  shrink: 'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6',
  monitor: 'M2 4h20v13H2Z M12 17v3 M8 20h8',
  rotate: 'M7 3h10v18H7Z M2 7v10l2-2 M22 17V7l-2 2',
};

export function ControlIcon({ name, color = ink.text, size = 22 }: { name: keyof typeof paths; color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} accessible={false} viewBox="0 0 24 24">
      <Path d={paths[name]} fill="none" stroke={color} strokeWidth={name === 'more' ? 3.5 : 1.8} strokeLinecap="round" strokeLinejoin="round"/>
    </Svg>
  );
}
