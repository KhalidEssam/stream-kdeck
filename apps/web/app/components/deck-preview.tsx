'use client';

import { useEffect, useState } from 'react';
import { DeckArt, keyTransform, phoneTransform, presets, type Preset } from './deck-art';
import type DeckMotion from './deck-motion';
import { SignalLines } from './signal-lines';

export function DeckPreview() {
  const [preset, setPreset] = useState<Preset>('Streaming');
  const [demo, setDemo] = useState<{ index: number; run: number } | null>(null);
  const [Motion, setMotion] = useState<typeof DeckMotion | null>(null);
  const [animate, setAnimate] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let active = true;
    function update() {
      setAnimate(!preference.matches);
      if (preference.matches) return setMotion(null);
      import('./deck-motion').then(({default: Player}) => {
        if (active && !preference.matches) setMotion(() => Player);
      }).catch(() => { /* Keep the interactive SVG if the player cannot load. */ });
    }
    update();
    preference.addEventListener('change', update);
    return () => {
      active = false;
      preference.removeEventListener('change', update);
    };
  }, []);

  const selected = demo?.index ?? null;
  const action = demo && presets[preset][demo.index];
  const replay = preset + '-' + (demo?.run ?? 0);
  const flowLabel = paused ? 'Resume background animation' : 'Pause background animation';

  return (
    <figure className="deck-preview">
      <div className="device">
        <SignalLines animate={animate} paused={paused} />
        <div className="deck-render" aria-hidden="true">
          {Motion ? <Motion key={replay} preset={preset} selected={selected} />
            : <DeckArt preset={preset} selected={selected} />}
        </div>
        {/* A stable button layer keeps focus while Remotion replays underneath. */}
        <svg className="deck-controls" viewBox="0 0 800 580" role="group" aria-label={`${preset} controls`}>
          <g transform={phoneTransform}>
            {presets[preset].map(([, label], index) => (
              <g key={index} transform={keyTransform(index)}>
                <foreignObject x="-5" y="-4" width="144" height="118">
                  <button type="button" className="deck-key" aria-label={label}
                    aria-pressed={selected === index}
                    onClick={() => setDemo(previous => ({ index, run: (previous?.run ?? 0) + 1 }))} />
                </foreignObject>
              </g>
            ))}
          </g>
        </svg>
      </div>
      <figcaption>
        <div className="deck-feedback" role="status" aria-live="polite" aria-atomic="true">
          {action ? (
            <div className="deck-outcome" key={replay}>
              <strong>{action[2]}</strong>
              <span>{action[3]}</span>
            </div>
          ) : (
            <span className="deck-hint">
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none"
                stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="m8 8 13 5-5 2 4 5-2 1-4-5-2 5zM4 4 2 2m6 2V1M4 8H1m11-4 2-2M4 12l-2 2" />
              </svg>
              Tap a key to see what it does
            </span>
          )}
        </div>
        <div className="deck-options">
          <div className="deck-presets" role="group" aria-label="Preview a deck">
            {(Object.keys(presets) as Preset[]).map(name => (
              <button key={name} type="button" aria-pressed={name === preset}
                onClick={() => { setPreset(name); setDemo(null); }}>{name}</button>
            ))}
          </div>
          <button className="signal-toggle" type="button" aria-label={flowLabel} title={flowLabel}
            onClick={() => setPaused(value => !value)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={paused ? 'M6 3v18l14-9Z' : 'M6 4h4v16H6zM14 4h4v16h-4z'} />
            </svg>
          </button>
        </div>
      </figcaption>
    </figure>
  );
}
