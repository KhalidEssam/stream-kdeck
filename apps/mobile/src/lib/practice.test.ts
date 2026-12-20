import { initialPractice, practice } from './practice';

it('simulates app and media controls locally, bounds volume and wraps tracks', () => {
  let deck = practice(initialPractice, 'files');
  expect(deck.app).toBe('Files');
  deck = practice(deck, 'audio_prev');
  expect(deck.track).toBe(3);
  expect(practice(deck, 'audio_next').track).toBe(1);
  expect(practice(deck, 'audio_play').playing).toBe(true);
  expect(practice(deck, 'audio_mute').muted).toBe(true);
  for (let i = 0; i < 12; i++) deck = practice(deck, 'audio_vol_up');
  expect(deck.volume).toBe(100);
  for (let i = 0; i < 12; i++) deck = practice(deck, 'audio_vol_down');
  expect(deck.volume).toBe(0);
  expect(initialPractice.volume).toBe(50);
});
