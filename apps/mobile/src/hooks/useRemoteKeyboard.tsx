import React, { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, StyleSheet, TextInput } from 'react-native';
import type { WebSocketService } from '../services/websocket.service';

// Different leading spaces identify consecutive native buffers. Several edits can
// arrive before React Native applies a controlled value reset. Keep only the length,
// never a copy of what the user typed. Padding also allows repeated Backspace.
const padding = ' '.repeat(8);
const alternate = '\u00a0' + padding.slice(1);

export function useRemoteKeyboard(ws: WebSocketService) {
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [sentinel, reset] = useState(padding);
  const previous = useRef({ marker: '', length: 0 });
  const [showKeyboard, setVisible] = useState(false);
  useEffect(() => {
    const blur = () => input.current?.blur();
    const hidden = Keyboard.addListener('keyboardDidHide', blur);
    const activity = AppState.addEventListener('change', state => {
      if (state !== 'active') blur();
    });
    return () => { hidden.remove(); activity.remove(); };
  }, []);

  const toggleKeyboard = () => {
    if (showKeyboard) input.current?.blur();
    else input.current?.focus();
  };

  const keyboardInput = ws.canType && <TextInput
    ref={input} style={styles.input} accessible={false} pointerEvents="none"
    value={sentinel} disableFullscreenUI autoCorrect={false} autoCapitalize="none"
    autoComplete="off" importantForAutofill="no" spellCheck={false} submitBehavior="submit"
    onFocus={() => setVisible(true)} onBlur={() => {
      previous.current = { marker: '', length: 0 };
      reset(padding);
      setVisible(false);
    }}
    onChangeText={text => {
      const marker = text[0] ?? sentinel[0];
      const start = previous.current.marker === marker ? previous.current.length : padding.length;
      if (text.length < start) ws.typeKey('Backspace');
      else for (const char of text.slice(start)) ws.typeKey(char);
      previous.current = { marker, length: text.length };
      reset(marker === ' ' ? alternate : padding);
    }}
    onSubmitEditing={() => {
      ws.typeKey('Enter');
      input.current?.blur();
    }}
  />;
  return { showKeyboard, toggleKeyboard, keyboardInput };
}

const styles = StyleSheet.create({
  input: { position: 'absolute', opacity: 0, width: 1, height: 1, bottom: 0, left: 0 },
});
