'use client';

import { useState } from 'react';
import { Phone, type Screen } from './product-art';

const screens = {
  Home: {
    title: 'A trackpad for the couch.',
    copy: 'Slide one finger to move the pointer. Tap to click, hold to drag, or scroll with two fingers. Pause the movie and turn down the volume without reaching for the mouse.',
    note: 'Free controls include Files and Calculator. The licensed view shown here adds quick access to typing, apps and the mixer.',
  },
  Live: {
    title: 'See what you’re controlling.',
    copy: 'Start Live to see your Windows screen on your phone. Tap directly on a window, pinch to zoom in on small text, or turn your phone sideways for a wider view.',
    note: 'Requires a license. One phone can view the screen at a time. Stop sharing from the desktop tray or lock the PC.',
  },
  Deck: {
    title: 'Your shortcuts, your layout.',
    copy: 'Put your most-used apps on the first row. Give a key a name and icon, then assign a shortcut or a sequence of actions. Switch to Media to mix individual apps.',
    note: 'Requires a license. In the new layout, choose Home, My Deck or your last screen as the starting view in Settings.',
  },
};

export function ScreenTour() {
  const [screen, setScreen] = useState<Screen>('Home');
  const info = screens[screen];
  return (
    <section className="section" id="features">
      <div className="landing-shell screen-tour">
        <div className="tour-heading">
          <p className="eyebrow">Interface preview</p>
          <h2>Explore the new layout.</h2>
          <div className="switcher" role="group" aria-label="Preview a phone screen">
            {(Object.keys(screens) as Screen[]).map((name) => (
              <button key={name} aria-pressed={screen === name} onClick={() => setScreen(name)}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="screen-stage">
          <div>
            <Phone screen={screen} />
          </div>
        </div>
        <div className="tour-details" aria-live="polite" aria-atomic="true">
          <h3>{info.title}</h3>
          <p className="summary">{info.copy}</p>
          <p>{info.note}</p>
          <small>Illustrated preview. Your installed version may look different.</small>
        </div>
      </div>
    </section>
  );
}
