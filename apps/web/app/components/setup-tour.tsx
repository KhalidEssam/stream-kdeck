'use client';

import { useCallback, useRef, useState } from 'react';
import { SetupScene, chapters } from './setup-scene';
import type SetupMotion from './setup-motion';

export function SetupTour({ paused }: { paused: boolean }) {
  const movie = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [start, setStart] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [Motion, setMotion] = useState<typeof SetupMotion | null>(null);
  const [error, setError] = useState(false);
  const finish = useCallback(() => {
    setPlaying(false);
    setEnded(true);
    setStart(null);
  }, []);
  const descriptions = [
    paused
      ? 'Start free without an account or use a one-time desktop license. New purchases are paused. Existing licenses still work.'
      : 'Choose Free controls or buy a one-time desktop license below. Use the same licensed account on your PC and phone.',
    'Get KDeck from Microsoft Store. Launch the agent and find its icon near the Windows clock. If licensed, choose Activate License in the tray menu.',
    'Open your testing invitation with the invited Google account. Join the test and install KDeck from Google Play. Choose Free controls or sign in.',
    'Connect both devices to the same private Wi-Fi. In the tray, choose Pair a phone. Scan the QR code with KDeck on Android within two minutes.',
    'Slide a finger to move the pointer. With a license, add a Terminal key to your deck, then tap it to launch a window on your PC.',
  ];
  function select(index: number, pointer: boolean) {
    setStart(null);
    setPlaying(false);
    setEnded(false);
    setStep(index);
    if (pointer && window.matchMedia('(max-width: 720px)').matches) {
      movie.current?.scrollIntoView({ block: 'nearest' });
    }
  }
  function toggle() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (!Motion) {
      setError(false);
      import('./setup-motion')
        .then((m) => setMotion(() => m.default))
        .catch(() => {
          setError(true);
          setPlaying(false);
          setStart(null);
        });
    }
    if (start === null) setStart(ended ? 0 : step);
    if (ended) setStep(0);
    setEnded(false);
    setPlaying(true);
  }
  return (
    <section className="section" id="how-it-works">
      <div className="landing-shell">
        <p className="eyebrow">How it works</p>
        <h2>From install to first tap.</h2>
        <div className="guide">
          <div>
            <div className="movie" ref={movie}>
              <div aria-hidden="true">
                {Motion && start !== null ? (
                  <Motion start={start} onStep={setStep} onEnd={finish} playing={playing} />
                ) : (
                  <SetupScene step={step} />
                )}
              </div>
              <div className="movie-bar">
                <button onClick={toggle}>
                  <svg width="15" height="16" viewBox="0 0 15 16" aria-hidden="true" fill="currentColor">
                    <path d={playing ? 'M1 1h5v14H1zM9 1h5v14H9z' : 'M1 1L14 8 1 15Z'} />
                  </svg>
                  {playing ? 'Pause' : ended ? 'Replay tour' : start !== null ? 'Resume' : 'Play tour'}
                </button>
                <span>
                  {step + 1} / {chapters.length}
                </span>
              </div>
              <div className="mobile-caption" aria-hidden="true">
                <strong>{chapters[step]}</strong>
                <p>{descriptions[step]}</p>
              </div>
            </div>
            {error && (
              <p role="status">The animation couldn’t load. Select a step to see its illustration.</p>
            )}
          </div>
          <div className="chapters">
            {chapters.map((name, index) => (
              <button key={name} aria-pressed={step === index} onClick={(event) => select(index, event.detail > 0)}>
                <span>0{index + 1}</span>
                <span>
                  <strong>{name}</strong>
                  <span>{descriptions[index]}</span>
                </span>
              </button>
            ))}
            <a href="/setup" className="nav-link">
              Downloads and pairing guide →
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
