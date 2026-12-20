import { memo, useEffect, useRef } from 'react';

// The crests travel out of phase. The last path meets the first so the
// strings keep moving through the loop without jumping or reversing together.
const strings = Array.from({ length: 60 }, (_, i) => {
  const path = (x: number, left: number, right: number, lift: number) =>
    `M0 ${470 + i * 3 + left} C220 ${530 - i * 10 + right} ${265 + x} ${-290 + i * 20 + left} ${540 + x} ${250 + i * 3 + lift} S${880 + x} ${-220 + i * 16 + right} 1160 ${100 + i * 5 - left}`;
  const still = path(0, 0, 0, 0);
  const spread = i - 30;
  const shapes = Array.from({ length: 24 }, (_, frame) => {
    const phase = frame * Math.PI / 12;
    const wave = Math.sin(phase);
    const roll = 1 - Math.cos(phase);
    return path(
      Math.round(wave * 44 + roll * 6),
      Math.round(wave * (72 + spread * 1.5)),
      Math.round(roll * (22 - spread) - wave * 90),
      Math.round(roll * 19 - wave * 26),
    );
  });
  return { still, shapes: [...shapes, still].join(';') };
});

export const SignalLines = memo(function SignalLines({ animate, paused }: { animate: boolean; paused: boolean }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const element = svg.current;
    if (!element || !animate) return;
    if (paused) {
      element.pauseAnimations();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) element.unpauseAnimations();
      else element.pauseAnimations();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [animate, paused]);

  return (
    <svg ref={svg} className="signal-lines" viewBox="0 0 1100 660" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="signal-flow" gradientUnits="userSpaceOnUse" x1="0" x2="800" spreadMethod="repeat">
          <stop stopColor="#8264ed" />
          <stop offset=".38" stopColor="#967aff" />
          <stop offset=".54" stopColor="#d4c9ff" />
          <stop offset=".7" stopColor="#967aff" />
          <stop offset="1" stopColor="#8264ed" />
          {animate && <animateTransform attributeName="gradientTransform" type="translate"
            from="0 0" to="800 0" dur="5s" repeatCount="indefinite" />}
        </linearGradient>
      </defs>
      <g stroke="url(#signal-flow)" strokeWidth="1.25">
        {strings.map(({ still, shapes }, i) => (
          <path key={i} opacity={0.13 + i * 0.007} d={still}>
            {animate && <animate attributeName="d" values={shapes} dur="12s" repeatCount="indefinite" />}
          </path>
        ))}
      </g>
    </svg>
  );
});
