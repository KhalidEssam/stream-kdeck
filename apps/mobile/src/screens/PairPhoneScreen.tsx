import { AccountHelp } from '../components/AccountHelp';
import React, { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getPairingCamera } from '../services/native-features';
import { Brand } from '../components/Brand';
import { readInvite } from '../services/phone-pairing';
import { ink } from '../theme';
import type { Invite } from '../../../../packages/shared/src/paired-channel';

interface Props {
  desktop: string;
  error?: string;
  onPair: (invite: Invite) => void;
  onCancel: () => void;
}

export function PairPhoneScreen(props: Props) {
  const camera = getPairingCamera();
  if (camera) return <PairScanner {...props} camera={camera} />;
  return (
    <SafeAreaView style={styles.page}>
      <Brand size={26} />
      <Text style={styles.title}>Camera unavailable</Text>
      <Text style={styles.body}>Install the latest KDeck development build to scan your desktop pairing code.</Text>
      <TouchableOpacity accessibilityRole="button" style={styles.cancel} onPress={props.onCancel}>
        <Text style={styles.action}>Back to desktop search</Text>
      </TouchableOpacity>
      <AccountHelp />
    </SafeAreaView>
  );
}

function PairScanner({ desktop, onPair, onCancel, error, camera }: Props & { camera: typeof import('expo-camera') }) {
  const { CameraView, useCameraPermissions } = camera;
  const [permission, request] = useCameraPermissions();
  const [warning, setWarning] = useState(error);
  const scanned = useRef(false);
  return (
    <SafeAreaView style={styles.page}>
      <Brand size={26} />
      <Text style={styles.title}>Pair this phone</Text>
      <Text style={styles.body}>Open the KDeck Agent tray menu on your PC and choose “Pair a phone”. Scan the code to enable remote control and Live.</Text>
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
      {warning && <Text accessibilityLiveRegion="polite" style={styles.error}>{warning}</Text>}
      <TouchableOpacity accessibilityRole="button" style={styles.cancel} onPress={onCancel}>
        <Text style={styles.action}>Choose another desktop</Text>
      </TouchableOpacity>
      <AccountHelp />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: ink.canvas, padding: 24, gap: 16, justifyContent: 'center', alignItems: 'center' },
  title: { color: ink.text, fontSize: 26, fontWeight: '800' },
  body: { color: ink.body, maxWidth: 360, textAlign: 'center', fontSize: 16, lineHeight: 23 },
  frame: { width: '100%', maxWidth: 320, flexShrink: 1, aspectRatio: 1, borderRadius: 16, overflow: 'hidden' },
  primary: { padding: 14, borderRadius: 10, backgroundColor: ink.violet },
  cancel: { padding: 14 },
  action: { color: ink.text, fontSize: 16, fontWeight: '700' },
  error: { color: ink.danger, textAlign: 'center' },
});
