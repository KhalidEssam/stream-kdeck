import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { HomeScreen } from './HomeScreen';
import { MainNavigation } from '../components/MainNavigation';
import type { WebSocketService } from '../services/websocket.service';

type Gesture = (event: object) => void;
let mockHandlers: Record<string, Gesture>;
let mockActivity: (state: string) => void;
let mockInput: { onChangeText: (text: string) => void; onSubmitEditing: () => void };
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null }), { virtual: true });
jest.mock('../components/AccountHelp', () => ({ AccountHelp: () => null }));
jest.mock('../components/Brand', () => ({ ControlIcon: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'div' }));
jest.mock('react-native', () => {
  const React = require('react');
  const Group = ({ children }: React.PropsWithChildren) => children;
  return {
    KeyboardAvoidingView: Group, View: Group, ScrollView: Group, Text: Group, Modal: Group,
    TextInput: (props: typeof mockInput) => { mockInput = props; return null; },
    Pressable: ({ accessibilityLabel, accessibilityState, onPress, children }: React.PropsWithChildren<{
      accessibilityLabel: string; accessibilityState?: { selected?: boolean }; onPress: () => void;
    }>) => React.createElement('button', {
      'aria-label': accessibilityLabel, 'aria-selected': accessibilityState?.selected, onClick: onPress,
    }, children),
    Platform: { OS: 'android' }, useWindowDimensions: () => ({ height: 720, width: 360, fontScale: 1 }),
    StyleSheet: { create: (styles: object) => styles },
    Animated: { View: Group, Value: class { setValue() {} } },
    PanResponder: { create: (handlers: typeof mockHandlers) => {
      mockHandlers = handlers;
      return { panHandlers: {} };
    } },
    Keyboard: { addListener: () => ({ remove() {} }) },
    AppState: { addEventListener: (_: string, listener: typeof mockActivity) => {
      // Track all listeners so the keyboard and gesture cleanup can run together.
      const previous = mockActivity;
      mockActivity = state => { previous?.(state); listener(state); };
      return { remove() {} };
    } },
  };
});

const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = env.IS_REACT_ACT_ENVIRONMENT;
beforeEach(() => { env.IS_REACT_ACT_ENVIRONMENT = true; mockActivity = () => {}; });
afterEach(() => { env.IS_REACT_ACT_ENVIRONMENT = previous; jest.useRealTimers(); });

async function renderHome(local: boolean, compatible = true) {
  const node = document.createElement('div');
  const root = createRoot(node);
  const socket = {
    desktopName: 'Test PC', canType: !local || compatible, canUseSystemControls: local || compatible,
    localControl: jest.fn(), typeKey: jest.fn(), clickMouse: jest.fn(), moveMouse: jest.fn(), scrollMouse: jest.fn(),
  };
  const props = { ws: socket as unknown as WebSocketService, feedback: '', onConnection: jest.fn(), onExpand: jest.fn() };
  const onLive = jest.fn();
  const onDeck = jest.fn();
  await act(async () => root.render(local
    ? <HomeScreen {...props} local onExit={jest.fn()} />
    : <HomeScreen {...props} local={false} onLive={onLive} onDeck={onDeck} onSettings={jest.fn()} />));
  const button = (label: string) => node.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]');
  return { button, socket, onLive, onDeck, close: () => act(() => root.unmount()) };
}

it('offers local input and system buttons without licensed routes', async () => {
  const { button, socket, close } = await renderHome(true);
  try {
    for (const label of ['Live', 'Deck', 'Apps', 'Mixer']) expect(button(label)).toBeNull();
    for (const label of ['Files', 'Calculator', 'Play / pause', 'Mute', 'Left click', 'Right click']) button(label)!.click();
    expect(socket.localControl.mock.calls.flat()).toEqual(['files', 'calculator', 'audio_play', 'audio_mute']);
    expect(socket.clickMouse.mock.calls).toEqual([['left', 'click'], ['right', 'click']]);
    expect(button('Keyboard')).toBeTruthy();
    const pad = ' '.repeat(8);
    await act(async () => {
      mockInput.onChangeText(pad + 'A');
      mockInput.onChangeText(pad + 'Aم🙂');
      mockInput.onChangeText('\u00a0' + ' '.repeat(6));
    });
    mockInput.onSubmitEditing();
    expect(socket.typeKey.mock.calls.flat()).toEqual(['A', 'م', '🙂', 'Backspace', 'Enter']);
  } finally { await close(); }
});

it('keeps the old local agent usable without unsupported typing', async () => {
  const { button, close } = await renderHome(true, false);
  try {
    expect(button('Keyboard')).toBeNull();
    expect(button('Mute')).toBeTruthy();
  } finally { await close(); }
});

it('only starts Live on request and routes Apps and Mixer to the deck', async () => {
  const { button, onLive, onDeck, close } = await renderHome(false);
  try {
    button('Home')!.click();
    button('Apps')!.click();
    button('Mixer')!.click();
    button('Deck')!.click();
    expect(onDeck.mock.calls).toEqual([['apps'], ['media'], []]);
    expect(onLive).not.toHaveBeenCalled();
    button('Live')!.click();
    expect(onLive).toHaveBeenCalledTimes(1);
  } finally { await close(); }
});

it.each(['home', 'live', 'deck'] as const)('keeps tab order stable on %s and ignores repeat taps', async active => {
  const node = document.createElement('div');
  const root = createRoot(node);
  const select = jest.fn();
  try {
    await act(async () => root.render(<MainNavigation active={active} onSelect={select} />));
    const buttons = Array.from(node.querySelectorAll('button'));
    expect(buttons.map(button => button.textContent)).toEqual(['Home', 'Live', 'Deck']);
    expect(node.querySelector('[aria-selected="true"]')?.textContent?.toLowerCase()).toBe(active);
    for (const button of buttons) button.click();
    expect(select.mock.calls.flat()).toEqual(['home', 'live', 'deck'].filter(tab => tab !== active));
  } finally { await act(async () => root.unmount()); }
});

it('moves the pointer, clicks and releases held buttons on background and unmount', async () => {
  jest.useFakeTimers();
  const { socket, close } = await renderHome(true);
  const point = { pageX: 20, pageY: 30 };
  const start = () => mockHandlers.onPanResponderGrant({ nativeEvent: { touches: [point] } });
  const release = () => mockHandlers.onPanResponderRelease({ nativeEvent: { changedTouches: [point] } });
  start();
  mockHandlers.onPanResponderMove({ nativeEvent: { touches: [{ ...point, pageX: 35 }] } });
  release();
  expect(socket.moveMouse).toHaveBeenCalled();
  expect(socket.clickMouse).not.toHaveBeenCalled();
  start();
  release();
  jest.advanceTimersByTime(400);
  start();
  jest.advanceTimersByTime(550);
  mockActivity('background');
  start();
  jest.advanceTimersByTime(550);
  await close();
  expect(socket.clickMouse.mock.calls.map(([, action]) => action)).toEqual(['click', 'down', 'up', 'down', 'up']);
});
