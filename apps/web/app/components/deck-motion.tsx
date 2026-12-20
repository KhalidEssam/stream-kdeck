import { Player } from '@remotion/player';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { DeckArt, type Preset } from './deck-art';

function DeckSequence({ preset }: { preset: Preset }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const clamp = { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' } as const;
  return <DeckArt preset={preset}
    reveal={interpolate(frame, [0, fps * 0.45], [0, 1], clamp)}
    press={interpolate(frame, [fps * 0.55, fps * 0.65, fps * 0.78, fps], [0, 1, 1, 0], clamp)}
  />;
}

export default function DeckMotion({ preset }: { preset: Preset }) {
  return (
    <Player component={DeckSequence} inputProps={{ preset }} key={preset}
      compositionWidth={800} compositionHeight={580} fps={30} durationInFrames={36}
      autoPlay initiallyMuted moveToBeginningWhenEnded={false} clickToPlay={false}
      style={{width: '100%', height: '100%'}} />
  );
}
