import { ink } from '../theme';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import {
  SpotlightRect,
  TooltipStyle,
  buildSpotlightPath,
  resolveTooltipStyle,
} from './GuidedTour.helpers';

type TourTargetRef = React.RefObject<React.ComponentRef<typeof View> | null>;

export interface GuidedTourRefs {
  tileGrid: TourTargetRef;
  tabBar: TourTargetRef;
  add: TourTargetRef;
  menu: TourTargetRef;
  contextStrip: TourTargetRef;
}

interface GuidedTourProps {
  visible: boolean;
  onDismiss: () => void;
  refs: GuidedTourRefs;
}

interface TourStep {
  targetKey: keyof GuidedTourRefs;
  title: string;
  body: string;
  preferredTooltipPosition: 'above' | 'below';
}

const TOUR_STEPS: TourStep[] = [
  {
    targetKey: 'tileGrid',
    title: 'Control your desktop',
    body: 'Tap an app key or AI tool to run it. Hold it for options. In Media, drag a slider to change the volume.',
    preferredTooltipPosition: 'above',
  },
  {
    targetKey: 'tabBar',
    title: 'Switch decks here',
    body: 'Run tools on your clipboard, open apps or mix audio. KDeck remembers your last tab.',
    preferredTooltipPosition: 'above',
  },
  {
    targetKey: 'add',
    title: 'Choose what appears',
    body: 'Use this button to add an app, add an AI tool or pin an audio source on the current tab.',
    preferredTooltipPosition: 'below',
  },
  {
    targetKey: 'menu',
    title: 'Make the deck yours',
    body: 'Open Settings to change the Apps layout or rearrange keys. Plugins and Trackpad live here too.',
    preferredTooltipPosition: 'below',
  },
  {
    targetKey: 'contextStrip',
    title: 'Shortcuts when you need them',
    body: 'Expand Shortcuts for global and app-specific keys. Pin the drawer to keep it open across tabs.',
    preferredTooltipPosition: 'above',
  },
];

export function GuidedTour({ visible, onDismiss, refs }: GuidedTourProps) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [currentStep, setCurrentStep] = useState(0);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);
  const [measureFailed, setMeasureFailed] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const step = TOUR_STEPS[currentStep];

  // Measure the target element whenever the step changes or the tour becomes visible.
  // Retries up to 4 times (100 ms apart) to handle conditionally-rendered elements;
  // falls back to a measureFailed state so the tooltip still renders.
  useEffect(() => {
    if (!visible) return;
    setSpotlightRect(null);
    setMeasureFailed(false);
    const targetRef = refs[TOUR_STEPS[currentStep].targetKey];
    let attempts = 0;
    let isCancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const tryMeasure = () => {
      attempts += 1;
      if (!targetRef.current) {
        if (attempts < 4) {
          timer = setTimeout(tryMeasure, 100);
        } else if (!isCancelled) {
          setMeasureFailed(true);
        }
        return;
      }
      targetRef.current.measure((_x, _y, width, height, pageX, pageY) => {
        if (isCancelled) return;
        if (width === 0 && height === 0) {
          if (attempts < 4) {
            timer = setTimeout(tryMeasure, 100);
          } else {
            setMeasureFailed(true);
          }
          return;
        }
        setSpotlightRect({ x: pageX, y: pageY, width, height });
      });
    };
    timer = setTimeout(tryMeasure, 50);
    return () => { isCancelled = true; clearTimeout(timer); };
  }, [visible, currentStep, refs, screenWidth, screenHeight]);

  // Fade in when spotlight rect is ready or measurement failed (fallback tooltip)
  useEffect(() => {
    if (spotlightRect || measureFailed) {
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();
    } else {
      fadeAnim.setValue(0);
    }
  }, [spotlightRect, measureFailed, fadeAnim]);

  // Reset to step 0 when tour re-opens
  useEffect(() => {
    if (visible) setCurrentStep(0);
  }, [visible]);

  const handleNext = () => {
    if (currentStep < TOUR_STEPS.length - 1) {
      fadeAnim.setValue(0);
      setCurrentStep((s) => s + 1);
    } else {
      onDismiss();
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      fadeAnim.setValue(0);
      setCurrentStep((s) => s - 1);
    }
  };

  const svgPath = buildSpotlightPath({ width: screenWidth, height: screenHeight }, spotlightRect);

  let tooltipStyle: TooltipStyle | null = null;
  if (spotlightRect) {
    tooltipStyle = resolveTooltipStyle(
      spotlightRect,
      step.preferredTooltipPosition,
      screenHeight,
    );
  }

  // When measurement fails fall back to a fixed centered position so the user
  // can still read the step and navigate with Back / Next.
  const centered = { top: Math.max(insets.top + 48, (screenHeight - 200) / 2), left: 16, right: 16 };
  const space = (tooltipStyle?.top ?? tooltipStyle?.bottom ?? 0);
  const effectiveTooltipStyle = tooltipStyle
    ? (space + 220 > screenHeight ? centered : tooltipStyle)
    : measureFailed ? centered : null;

  const isLastStep = currentStep === TOUR_STEPS.length - 1;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onDismiss}>
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {/* SVG overlay — always rendered so the dark backdrop is immediate */}
        <Svg
          width={screenWidth}
          height={screenHeight}
          style={StyleSheet.absoluteFill}
        >
          <Path
            d={svgPath}
            fill="rgba(0,0,0,0.75)"
            fillRule="evenodd"
          />
        </Svg>

        {/* Keep Skip clear of the menu and add button. */}
        <TouchableOpacity style={[styles.skipBtn, { top: insets.top + 8 }, step.targetKey === 'menu' && { right: undefined, left: 16 }]} onPress={onDismiss} activeOpacity={0.75}>
          <Text style={styles.skipBtnText}>Skip tour</Text>
        </TouchableOpacity>

        {/* Tooltip card — fades in after measurement (or fallback on failure) */}
        {effectiveTooltipStyle && (
          <Animated.View
            style={[styles.tooltip, effectiveTooltipStyle, { opacity: fadeAnim }]}
            pointerEvents="box-none"
          >
            <Text style={styles.tooltipTitle}>{step.title}</Text>
            <Text style={styles.tooltipBody}>{step.body}</Text>

            <View style={styles.navRow}>
              <Text style={styles.stepLabel}>
                Step {currentStep + 1} of {TOUR_STEPS.length}
              </Text>
              <View style={styles.navButtons}>
                <TouchableOpacity
                  style={[styles.backBtn, currentStep === 0 && styles.backBtnDisabled]}
                  onPress={handleBack}
                  activeOpacity={0.75}
                  disabled={currentStep === 0}
                >
                  <Text style={styles.backBtnText}>← Back</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.nextBtn}
                  onPress={handleNext}
                  activeOpacity={0.8}
                >
                  <Text style={styles.nextBtnText}>
                    {isLastStep ? 'Done' : 'Next →'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  skipBtn: {
    position: 'absolute',
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  skipBtnText: {
    color: ink.body,
    fontSize: 13,
    fontWeight: '600',
  },
  tooltip: {
    position: 'absolute',
    backgroundColor: '#1E1E30',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ink.lavender,
    padding: 16,
  },
  tooltipTitle: {
    color: ink.text,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
  },
  tooltipBody: {
    color: ink.body,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepLabel: {
    color: ink.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  navButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  backBtn: {
    backgroundColor: ink.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backBtnDisabled: {
    opacity: 0.3,
  },
  backBtnText: {
    color: ink.body,
    fontSize: 13,
    fontWeight: '600',
  },
  nextBtn: {
    backgroundColor: ink.violet,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  nextBtnText: {
    color: ink.text,
    fontSize: 13,
    fontWeight: '700',
  },
});
