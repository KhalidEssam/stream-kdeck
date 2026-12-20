import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ink } from '../theme';

export function Brand({ size = 24 }: { size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Svg width={size} height={size} viewBox="0 0 34 32">
        <Path fill={ink.text} d="M1 2H10V30H1Z"/>
        <Path fill={ink.lavender} d="M13 13 23 2H34L21 16 34 30H23L13 19Z"/>
      </Svg>
      <Text style={{ color: ink.text, fontWeight: '800', letterSpacing: -0.8, fontSize: size }}>KDeck</Text>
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
  trackpad: 'M4 3h16v18H4Z M4 15h16 M12 15v6',
  settings: 'M3 6h4m4 0h10M3 18h10m4 0h4 M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  keyboard: 'M2 5h20v14H2Z M6 9h.2m4 0h.2m4 0h.2m4 0h.2 M6 12h.2m4 0h.2m4 0h.2m4 0h.2 M8 15h8',
  rotate: 'M7 3h10v18H7Z M2 7v10l2-2 M22 17V7l-2 2',
};

export function ControlIcon({ name }: {name: keyof typeof paths}) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Path d={paths[name]} fill="none" stroke={ink.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"/>
    </Svg>
  );
}
