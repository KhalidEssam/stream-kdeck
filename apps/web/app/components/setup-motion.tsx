import { Player, type PlayerRef } from '@remotion/player';
import { Easing, interpolate, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { useEffect, useRef } from 'react';
import { SetupScene, chapters, fps, framesPerStep } from './setup-scene';

function Chapter({ step }: { step: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ramp = (start: number, end: number) =>
    interpolate(frame, [start * fps, end * fps], [0, 1], {
      extrapolateRight: 'clamp',
      extrapolateLeft: 'clamp',
      easing: Easing.inOut(Easing.cubic),
    });
  return (
    <SetupScene
      step={step}
      enter={ramp(0, 0.4)}
      progress={ramp(0.65, step === 4 ? 1.35 : 3.1)}
      finish={step === 4 ? ramp(1.35, 1.85) : ramp(3.1, 3.55)}
    />
  );
}

function Walkthrough() {
  return (
    <>
      {chapters.map((name, i) => (
        <Sequence key={name} name={name} from={i * framesPerStep} durationInFrames={framesPerStep}>
          <Chapter step={i} />
        </Sequence>
      ))}
    </>
  );
}

export default function SetupMotion({
  start,
  onStep,
  onEnd,
  playing,
}: {
  start: number;
  onStep: (i: number) => void;
  onEnd: () => void;
  playing: boolean;
}) {
  const ref = useRef<PlayerRef>(null);
  useEffect(() => {
    const player = ref.current;
    if (!player) return;
    let current = start;
    const update = () => {
      const next = Math.floor(player.getCurrentFrame() / framesPerStep);
      if (next !== current) {
        current = next;
        onStep(next);
      }
    };
    player.addEventListener('frameupdate', update);
    player.addEventListener('ended', onEnd);
    return () => {
      player.removeEventListener('frameupdate', update);
      player.removeEventListener('ended', onEnd);
    };
  }, [onEnd, onStep, start]);
  useEffect(() => {
    if (playing) ref.current?.play();
    else ref.current?.pause();
  }, [playing]);
  return (
    <Player
      component={Walkthrough}
      ref={ref}
      compositionWidth={800}
      compositionHeight={500}
      initialFrame={start * framesPerStep}
      durationInFrames={chapters.length * framesPerStep}
      initiallyMuted
      fps={fps}
      clickToPlay={false}
      moveToBeginningWhenEnded={false}
      style={{ width: '100%' }}
    />
  );
}
