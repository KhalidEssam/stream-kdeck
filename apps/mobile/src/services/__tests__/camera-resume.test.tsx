import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppState } from 'react-native';
import { PairPhoneScreen } from '../../screens/PairPhoneScreen';
import { getPairingCamera } from '../native-features';

jest.mock('react-native', () => {
  const content = ({ children }: React.PropsWithChildren) => children;
  return {
    AppState: { addEventListener: jest.fn() },
    ScrollView: content, Text: content, TouchableOpacity: content, View: content,
    StyleSheet: { create: (styles: object) => styles },
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: React.PropsWithChildren) => children,
}));
jest.mock('../../components/Brand', () => ({ Brand: () => null }));
jest.mock('../../components/AccountHelp', () => ({ AccountHelp: () => null }));
jest.mock('../phone-pairing', () => ({}));
jest.mock('../native-features', () => ({ getPairingCamera: jest.fn() }));

it('reflects camera changes in Settings on resume without re-prompting', async () => {
  const remove = jest.fn();
  let change!: (state: string) => void;
  (AppState.addEventListener as jest.Mock).mockImplementation((_, listener) => {
    change = listener;
    return { remove };
  });
  const request = jest.fn();
  let granted = false;
  const refresh = jest.fn();
  (getPairingCamera as jest.Mock).mockReturnValue({
    CameraView: () => 'Scanner ready',
    useCameraPermissions() {
      const [allowed, setAllowed] = useState(false);
      refresh.mockImplementation(async () => setAllowed(granted));
      return [{ granted: allowed, canAskAgain: false }, request, refresh];
    },
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => root.render(<PairPhoneScreen desktop="fixture" onPair={jest.fn()} onCancel={jest.fn()} />));
    expect(container.textContent).toContain('Open camera settings');
    change('background');
    expect(refresh).not.toHaveBeenCalled();
    granted = true;
    await act(async () => change('active'));
    expect(container.textContent).toContain('Scanner ready');
    granted = false;
    await act(async () => change('active'));
    expect(container.textContent).toContain('Open camera settings');
    expect(request).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    env.IS_REACT_ACT_ENVIRONMENT = previous;
  }
  expect(remove).toHaveBeenCalledTimes(1);
});
