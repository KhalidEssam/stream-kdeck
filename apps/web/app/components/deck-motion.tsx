import { Player } from '@remotion/player';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { DeckArt, type DeckFrame } from './deck-art';

function DeckSequence({ preset, selected }: DeckFrame) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const clamp = { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' } as const;
  const intro = selected === null;
  return <DeckArt preset={preset} selected={selected}
    reveal={intro ? interpolate(frame, [0, fps * 0.45], [0, 1], clamp) : 1}
    press={intro
      ? interpolate(frame, [fps * 0.55, fps * 0.65, fps * 0.78, fps], [0, 1, 1, 0], clamp)
      : interpolate(frame, [0, fps * 0.08, fps * 0.14, fps * 0.3], [0, 1, 1, 0], clamp)}
    progress={interpolate(frame, [fps * 0.1, fps * 0.68], [0, 1], {
      ...clamp, easing: Easing.out(Easing.cubic),
    })}
  />;
}

export default function DeckMotion({ preset, selected }: DeckFrame) {
  return (
    <Player component={DeckSequence} inputProps={{ preset, selected }}
      compositionWidth={800} compositionHeight={580} fps={30} durationInFrames={36}
      autoPlay initiallyMuted moveToBeginningWhenEnded={false} clickToPlay={false}
      style={{width: '100%', height: '100%'}} />
  );
}
