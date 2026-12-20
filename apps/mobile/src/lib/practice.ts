import type { LocalControl } from '../../../../packages/shared/src/schema';

export const initialPractice = { playing: false, volume: 50, muted: false, track: 1, app: '' };

export function practice(state: typeof initialPractice, action: LocalControl) {
  switch (action) {
    case 'files': return { ...state, app: 'Files' };
    case 'calculator': return { ...state, app: 'Calculator' };
    case 'audio_play': return { ...state, playing: !state.playing };
    case 'audio_mute': return { ...state, muted: !state.muted };
    case 'audio_prev': return { ...state, track: state.track === 1 ? 3 : state.track - 1 };
    case 'audio_next': return { ...state, track: state.track % 3 + 1 };
    case 'audio_vol_up':
    case 'audio_vol_down':
      return { ...state, muted: false, volume: Math.max(0, Math.min(100, state.volume + (action === 'audio_vol_up' ? 10 : -10))) };
  }
}
