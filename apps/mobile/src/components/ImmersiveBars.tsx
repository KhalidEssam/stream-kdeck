import React from 'react';
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { Platform, type ViewProps } from 'react-native';

// The Android view must mount inside the trackpad modal. Older development
// clients and Expo Go retain the JS fullscreen layout without this module.
const Bars = Platform.OS === 'android' && requireOptionalNativeModule('KDeckImmersive')
  ? requireNativeView<ViewProps & { forceLandscape: boolean }>('KDeckImmersive')
  : null;

export function ImmersiveBars({ forceLandscape }: { forceLandscape: boolean }) {
  return Bars ? (
    <Bars forceLandscape={forceLandscape} pointerEvents="none" accessible={false}
      style={{ position: 'absolute', width: 1, height: 1 }} />
  ) : null;
}
