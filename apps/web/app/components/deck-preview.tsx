'use client';

import { useEffect, useState } from 'react';
import { DeckArt, presets, type Preset } from './deck-art';
import type DeckMotion from './deck-motion';

export function DeckPreview() {
  const [preset, setPreset] = useState<Preset>('Streaming');
  const [Motion, setMotion] = useState<typeof DeckMotion | null>(null);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let active = true;
    function update() {
      if (preference.matches) return setMotion(null);
      import('./deck-motion').then(({default: Player}) => {
        if (active && !preference.matches) setMotion(() => Player);
      }).catch(() => { /* The static deck remains interactive offline. */ });
    }
    update();
    preference.addEventListener('change', update);
    return () => {
      active = false;
      preference.removeEventListener('change', update);
    };
  }, []);
  return (
    <figure className="deck-preview">
      <div className="device" role="img" aria-label={`Phone with ${preset} controls for ${presets[preset].map(([,name]) => name).join(', ')}`}>
        {Motion ? <Motion preset={preset}/> : <DeckArt preset={preset}/>}
      </div>
      <figcaption aria-label="Preview a deck">
        {(Object.keys(presets) as Preset[]).map(name => (
          <button key={name} type="button" aria-pressed={name === preset} onClick={() => setPreset(name)}>{name}</button>
        ))}
      </figcaption>
    </figure>
  );
}
