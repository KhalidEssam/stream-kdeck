import { ink } from '../theme';
import React, {
  forwardRef,
  useRef,
  useImperativeHandle,
} from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { Animated, View, Text, StyleSheet, PanResponder } from 'react-native';

const FAB_SIZE = 64;
const REST_RIGHT = 44 - FAB_SIZE; // Keep a full touch target visible.
const SNAP_RIGHT = 16;              // fully visible, 16px from right edge
const SNAP_THRESHOLD = (REST_RIGHT + SNAP_RIGHT) / 2;

export interface PeekFabHandle {
  resetToPeeking: () => void;
}

interface Props {
  onPress: () => void;
  showBadge: boolean;
  tourRef?: React.RefObject<React.ComponentRef<typeof View> | null>;
}

export const PeekFab = forwardRef<PeekFabHandle, Props>(function PeekFab(
  { onPress, showBadge, tourRef },
  ref,
) {
  const rightOffset = useRef(new Animated.Value(REST_RIGHT)).current;
  const currentRightRef = useRef(REST_RIGHT);
  const isExpandedRef = useRef(false);
  const panStartRight = useRef(REST_RIGHT);
  const reducedMotion = useReducedMotion();
  // keep onPress stable inside PanResponder closure
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  const rotation = rightOffset.interpolate({
    inputRange: [REST_RIGHT, SNAP_RIGHT],
    outputRange: ['-12deg', '0deg'],
    extrapolate: 'clamp',
  });

  // counter-rotation keeps the + upright while the button is tilted
  const counterRotation = rightOffset.interpolate({
    inputRange: [REST_RIGHT, SNAP_RIGHT],
    outputRange: ['12deg', '0deg'],
    extrapolate: 'clamp',
  });

  const snapToRef = useRef((toValue: number) => {
    isExpandedRef.current = toValue === SNAP_RIGHT;
    currentRightRef.current = toValue;
    if (reducedMotion) return rightOffset.setValue(toValue);
    Animated.spring(rightOffset, {
      toValue,
      tension: 80,
      friction: 10,
      useNativeDriver: false,
    }).start();
  });

  useImperativeHandle(ref, () => ({
    resetToPeeking: () => snapToRef.current(REST_RIGHT),
  }));

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        panStartRight.current = currentRightRef.current;
      },
      onPanResponderMove: (_, { dx }) => {
        // dragging left (negative dx) moves the button rightward on screen
        const newRight = Math.max(
          REST_RIGHT,
          Math.min(SNAP_RIGHT, panStartRight.current - dx)
        );
        rightOffset.setValue(newRight);
        currentRightRef.current = newRight;
      },
      onPanResponderRelease: (_, { dx }) => {
        const moved = Math.abs(dx);
        if (moved < 5) {
          // treat as tap
          if (!isExpandedRef.current) {
            snapToRef.current(SNAP_RIGHT);
          } else {
            onPressRef.current();
          }
        } else {
          // snap based on threshold
          if (currentRightRef.current >= SNAP_THRESHOLD) {
            snapToRef.current(SNAP_RIGHT);
          } else {
            snapToRef.current(REST_RIGHT);
          }
        }
      },
    }),
  ).current;

  return (
    <Animated.View
      ref={tourRef}
      style={[
        styles.fab,
        { right: rightOffset, transform: [{ rotate: rotation }] },
      ]}
      accessible
      onAccessibilityTap={onPress}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={({ nativeEvent }) => { if (nativeEvent.actionName === 'activate') onPress(); }}
      accessibilityRole="button"
      accessibilityLabel="Add tile"
      {...panResponder.panHandlers}
    >
      <Animated.View style={{ transform: [{ rotate: counterRotation }] }}>
        <Text style={styles.plus}>+</Text>
      </Animated.View>
      {showBadge && <View style={styles.badge} />}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    bottom: 132,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: 20,
    backgroundColor: ink.violet,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: ink.violet,
    shadowOpacity: 0.15,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.25)',
  },
  plus: {
    color: ink.text,
    fontSize: 28,
    fontWeight: '300',
    lineHeight: 32,
    includeFontPadding: false,
  },
  badge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: ink.text,
    borderWidth: 2,
    borderColor: ink.lavender,
  },
});
