import { AccountHelp } from '../components/AccountHelp';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getPairingCamera } from '../services/native-features';
import { Brand } from '../components/Brand';
import { readInvite } from '../services/phone-pairing';
import { ink } from '../theme';
import type { Invite } from '../../../../packages/shared/src/paired-channel';

interface Props {
  desktop: string;
  local?: boolean;
  error?: string;
  onPair: (invite: Invite) => void;
  onCancel: () => void;
}

export function PairPhoneScreen(props: Props) {
  const camera = getPairingCamera();
  if (camera) return <PairScanner {...props} camera={camera} />;
  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
      <Brand size={26} />
      <Text style={styles.title}>Camera unavailable</Text>
      <Text style={styles.body}>Update KDeck to scan the pairing code, or try the practice deck without a camera.</Text>
      <TouchableOpacity accessibilityRole="button" style={styles.cancel} onPress={props.onCancel}>
        <Text style={styles.action}>Back to desktop search</Text>
      </TouchableOpacity>
      <AccountHelp />
      </ScrollView>
    </SafeAreaView>
  );
}

function PairScanner({ desktop, local, onPair, onCancel, error, camera }: Props & { camera: typeof import('expo-camera') }) {
  const { CameraView, useCameraPermissions } = camera;
  const [permission, request, refresh] = useCameraPermissions();
  const [warning, setWarning] = useState(error);
  const scanned = useRef(false);

  useEffect(() => {
    // Expo reads permission on mount. Android Settings can change it while this screen stays mounted.
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void refresh().catch(() => setWarning('Could not check camera access. Try again.'));
      }
    });
    return () => subscription.remove();
  }, [refresh]);

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
      <Brand size={26} />
      <Text style={styles.title}>Pair this phone</Text>
      <Text style={styles.body}>Open the KDeck Agent tray menu on your PC and choose “Pair a phone”. {local ? 'Scan to allow Files, Calculator, media, mouse control and basic typing.' : 'Scan to allow remote control and Live.'} Only pair a desktop you trust.</Text>
      {permission?.granted ? (
        <View style={styles.frame}>
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onMountError={() => setWarning('Could not open your camera. Close other camera apps and try again.')}
            onBarcodeScanned={({ data }) => {
              if (scanned.current) return;
              const invite = readInvite(data, desktop);
              if (!invite) return setWarning('Scan the code from the desktop you connected to.');
              scanned.current = true;
              onPair(invite);
            }} />
        </View>
      ) : (
        <TouchableOpacity accessibilityRole="button" style={styles.primary} onPress={() => {
          const action = permission?.canAskAgain === false ? Linking.openSettings() : request();
          void action.catch(() => setWarning('Allow camera access in Settings to scan the code.'));
        }}>
          <Text style={styles.action}>{permission?.canAskAgain === false ? 'Open camera settings' : 'Allow camera to scan'}</Text>
        </TouchableOpacity>
      )}
      {permission && !permission.granted && !permission.canAskAgain && <Text style={styles.body}>Camera access is off. You can enable it in Settings or go back and try the practice deck.</Text>}
      {warning && <Text accessibilityLiveRegion="polite" style={styles.error}>{warning}</Text>}
      <TouchableOpacity accessibilityRole="button" style={styles.cancel} onPress={onCancel}>
        <Text style={styles.action}>Choose another desktop</Text>
      </TouchableOpacity>
      <AccountHelp />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: ink.canvas },
  content: { flexGrow: 1, padding: 24, gap: 16, justifyContent: 'center', alignItems: 'center' },
  title: { color: ink.text, fontSize: 26, fontWeight: '800' },
  body: { color: ink.body, maxWidth: 360, textAlign: 'center', fontSize: 16, lineHeight: 23 },
  frame: { width: '100%', maxWidth: 320, flexShrink: 1, aspectRatio: 1, borderRadius: 16, overflow: 'hidden' },
  primary: { padding: 14, borderRadius: 10, backgroundColor: ink.violet },
  cancel: { padding: 14 },
  action: { color: ink.text, fontSize: 16, fontWeight: '700' },
  error: { color: ink.danger, textAlign: 'center' },
});
