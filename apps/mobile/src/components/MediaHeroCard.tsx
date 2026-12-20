import { ink } from '../theme';
import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  PanResponder,
  TouchableOpacity,
} from 'react-native';
import { ControlIcon } from './Brand';
import { MediaSession } from '../types/schema';

interface Props {
  session: MediaSession;
  selected: boolean;
  onSelect: (session: MediaSession) => void;
  onOptions: (session: MediaSession) => void;
  platform: 'win32' | 'darwin' | null;
  onVolumeChange: (session: MediaSession, volume: number) => void;
  onMuteToggle: (session: MediaSession) => void;
}

const AVATAR_PALETTE = ['#5B4FE8', '#E85B7F', '#4FC8E8', '#E8A84F', '#7FE85B', '#B84FE8'];

function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = ((h << 5) - h + name.charCodeAt(i)) | 0;
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length];
}

function AppIcon({ session, size }: { session: MediaSession; size: number }) {
  if (session.iconBase64) {
    return (
      <Image
        source={{ uri: `data:image/png;base64,${session.iconBase64}` }}
        style={{ width: size, height: size, borderRadius: size * 0.22 }}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        backgroundColor: avatarColor(session.processName),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: ink.text, fontSize: size * 0.45, fontWeight: '700' }}>
        {session.label.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const THUMB_RADIUS = 7;

export function MediaHeroCard({ session, selected, onSelect, onOptions, platform, onVolumeChange, onMuteToggle }: Props) {
  const [sliderWidth, setSliderWidth] = useState(0);
  const sliderWidthRef = useRef(0);
  const controlsDisabled = session.active === false;

  const latestSession = useRef(session);
  latestSession.current = session;

  const panResponder = useMemo(() => {
    const setPosition = (x: number) => {
      if (controlsDisabled || !sliderWidthRef.current) return;
      onVolumeChange(latestSession.current, Math.max(0, Math.min(1, x / sliderWidthRef.current)));
    };
    // Let vertical swipes scroll the mixer without setting the volume on touch-down.
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !controlsDisabled,
      onPanResponderMove: (event, { dx, dy }) => {
        if (Math.abs(dx) > Math.max(4, Math.abs(dy))) setPosition(event.nativeEvent.locationX);
      },
      onPanResponderRelease: (event, { dx, dy }) => {
        if (Math.abs(dy) < 5 || Math.abs(dx) > Math.abs(dy)) setPosition(event.nativeEvent.locationX);
      },
    });
  }, [controlsDisabled, onVolumeChange]);

  const isPinnedOffline = controlsDisabled;
  const isMuted = session.muted && !isPinnedOffline;
  const vol = session.volume;
  const fillPct = `${Math.round(vol * 100)}%` as `${number}%`;
  const thumbLeft = Math.max(0, vol * sliderWidth - THUMB_RADIUS);

  return (
    <View style={[styles.card, isMuted && styles.cardMuted, selected && !controlsDisabled && styles.selected, isPinnedOffline && styles.cardPinnedOffline]}>
      {/* Top row: icon + name + mute button */}
      <View style={styles.topRow}>
        <TouchableOpacity style={styles.select} accessibilityRole="button"
          accessibilityState={{ selected: selected && !controlsDisabled }}
          accessibilityHint="Select for volume buttons. Hold for options."
          onPress={() => controlsDisabled ? onOptions(session) : onSelect(session)}
          onLongPress={() => onOptions(session)}>
          <AppIcon session={session} size={36} />
          <View style={styles.meta}>
            <Text style={styles.name} numberOfLines={1}>{session.label}</Text>
            <Text style={[styles.status, isMuted && styles.statusMuted]}>
              {isPinnedOffline ? 'Waiting for audio' : isMuted ? 'Muted' : session.pinned ? 'Pinned' : 'Active'}
            </Text>
            {platform === 'darwin' && session.processName === 'system' && (
              <Text style={styles.macNote}>Per-app volume is available on Windows</Text>
            )}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.muteBtn, isMuted && styles.muteBtnActive, isPinnedOffline && styles.muteBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel={`${isMuted ? 'Unmute' : 'Mute'} ${session.label}`}
          onPress={() => onMuteToggle(session)}
          disabled={isPinnedOffline}
          activeOpacity={0.75}
        >
          <Text style={styles.muteIcon}>{isMuted ? 'Unmute' : 'Mute'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.options} accessibilityRole="button"
          accessibilityLabel={`${session.label} options`} onPress={() => onOptions(session)}>
          <ControlIcon name="more" size={20} color={ink.body} />
        </TouchableOpacity>
      </View>

      {/* Slider row */}
      <View style={[styles.sliderRow, (isMuted || isPinnedOffline) && styles.sliderRowMuted]}>
        <Text style={styles.sliderEdge}>0</Text>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`${session.label} volume`}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(vol * 100) }}
          accessibilityState={{ disabled: controlsDisabled }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({nativeEvent: {actionName}}) => {
            if (controlsDisabled || !['increment','decrement'].includes(actionName)) return;
            onVolumeChange(session, Math.max(0, Math.min(1, vol + (actionName === 'increment' ? 0.05 : -0.05))));
          }}
          style={styles.sliderHitArea}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            sliderWidthRef.current = w;
            setSliderWidth(w);
          }}
          {...panResponder.panHandlers}
        >
          <View pointerEvents="none" style={styles.sliderTrack}>
            <View
              style={[
                styles.sliderFill,
                { width: fillPct, backgroundColor: isMuted ? ink.danger : ink.lavender },
              ]}
            />
          </View>
          {sliderWidth > 0 && (
            <View pointerEvents="none" style={[styles.sliderThumb, { left: thumbLeft }]} />
          )}
        </View>
        <Text style={styles.sliderEdge}>100</Text>
        <Text style={[styles.volPct, isMuted && styles.volPctMuted]}>
          {Math.round(vol * 100)}%
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ink.panel,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: ink.line,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 4,
    marginHorizontal: 12,
    marginBottom: 12,
    gap: 2,
  },
  cardMuted: {
    borderColor: '#441a1a',
    backgroundColor: '#160d0d',
  },
  cardPinnedOffline: {
    borderColor: '#2a2a44',
    backgroundColor: '#12121f',
  },
  selected: { borderColor: ink.lavender },
  select: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10 },
  options: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { flex: 1, gap: 2 },
  name: { color: ink.text, fontSize: 15, fontWeight: '700' },
  nameMuted: { color: ink.danger },
  status: { color: ink.muted, fontSize: 13 },
  statusMuted: { color: ink.danger },
  macNote: { color: ink.muted, fontSize: 12, marginTop: 2 },
  muteBtn: {
    minWidth: 64,
    paddingHorizontal: 8,
    minHeight: 44,
    backgroundColor: ink.key,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: ink.line,
    flexShrink: 0,
  },
  muteBtnActive: {
    backgroundColor: '#1a0d0d',
    borderColor: '#441a1a',
  },
  muteBtnDisabled: { opacity: 0.45 },
  muteIcon: { color: ink.text, fontWeight: '700', fontSize: 13 },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sliderRowMuted: { opacity: 0.85 },
  sliderEdge: { color: ink.muted, fontSize: 9, minWidth: 8, textAlign: 'center' },
  sliderHitArea: {
    flex: 1,
    height: 44,
    justifyContent: 'center',
  },
  sliderTrack: {
    height: 6,
    backgroundColor: ink.key,
    borderRadius: 3,
  },
  sliderFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: '100%',
    borderRadius: 3,
  },
  sliderThumb: {
    position: 'absolute',
    top: 15,
    width: THUMB_RADIUS * 2,
    height: THUMB_RADIUS * 2,
    borderRadius: THUMB_RADIUS,
    backgroundColor: ink.text,
    shadowColor: ink.violet,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
    elevation: 4,
  },
  volPct: { color: ink.lavender, fontSize: 12, fontWeight: '700', minWidth: 32, textAlign: 'right' },
  volPctMuted: { color: ink.danger },
});
