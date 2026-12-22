import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Alert, Linking } from 'react-native';
import { AccountHelp } from './AccountHelp';

jest.mock('../lib/webBase', () => ({ webBase: 'https://kdeck.rwaq.app' }));
jest.mock('../lib/auth', () => ({ currentUserId: jest.fn() }));
jest.mock('react-native', () => {
  const React = require('react');
  const Group = ({ children }: React.PropsWithChildren) => children;
  return {
    Alert: { alert: jest.fn() },
    Linking: { openURL: jest.fn() },
    View: Group,
    Text: Group,
    TouchableOpacity: ({ children, onPress }: React.PropsWithChildren<{ onPress: () => void }>) =>
      React.createElement('button', { onClick: onPress }, children),
  };
});

it('uses the companion guide for both the Android link and its browser fallback', async () => {
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  const node = document.createElement('div');
  const root = createRoot(node);
  try {
    await act(async () => root.render(<AccountHelp />));
    const link = Array.from(node.querySelectorAll('button')).find(b => b.textContent === 'Desktop setup guide');
    expect(link).toBeDefined();
    jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error('No browser'));
    await act(async () => link!.click());
    expect(Linking.openURL).toHaveBeenCalledWith('https://kdeck.rwaq.app/app/setup');
    expect(Alert.alert).toHaveBeenCalledWith('Setup', expect.stringContaining('kdeck.rwaq.app/app/setup'));
  } finally {
    act(() => root.unmount());
    env.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});
