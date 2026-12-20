import { ink } from '../theme';
import React from 'react';
import {
  ScrollView,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, SignalArt } from '../components/Brand';
import { openWebPage } from '../lib/webLinks';

interface Props {
  onRequestActivation: () => void;
}


export function LicenseGateScreen({ onRequestActivation }: Props) {
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.inner}>
        <Brand />
        <SignalArt />
        <Text style={styles.title}>Activate your desktop</Text>
        <Text style={styles.body}>
          Pair your phone with a licensed desktop to use your tiles, shortcuts and AI tools.
        </Text>

        <TouchableOpacity accessibilityRole="button"
          style={styles.primaryButton}
          onPress={() => openWebPage('purchase')}
          activeOpacity={0.8}
        >
          <Text style={styles.primaryButtonText}>View plans and pricing</Text>
        </TouchableOpacity>

        <Text style={styles.divider}>Already purchased?</Text>

        <TouchableOpacity accessibilityRole="button"
          style={styles.secondaryButton}
          onPress={onRequestActivation}
          activeOpacity={0.8}
        >
          <Text style={styles.secondaryButtonText}>Activate on Desktop</Text>
        </TouchableOpacity>

        <Text style={styles.hint}>
          Tap "Activate on Desktop" to open the activation dialog on your PC, then
          enter your license key.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container:  { flex: 1, backgroundColor: ink.canvas },
  inner: {
    flexGrow:          1,
    justifyContent:    'center',
    alignItems:        'center',
    padding: 24,
  },
  title: { color: ink.text, fontSize: 28, fontWeight: '800', marginBottom: 12, textAlign: 'center' },
  body:  {
    color: ink.muted,
    fontSize:      14,
    lineHeight:    22,
    textAlign:     'center',
    marginBottom:  32,
  },
  primaryButton: {
    backgroundColor: ink.violet,
    borderRadius:    12,
    paddingVertical: 15,
    paddingHorizontal: 32,
    width:           '100%',
    alignItems:      'center',
    marginBottom:    20,
  },
  primaryButtonText:   { color: ink.text, fontSize: 16, fontWeight: '700' },
  divider:             { color: ink.muted, fontSize: 13, marginBottom: 16 },
  secondaryButton: {
    borderWidth:     1,
    borderColor:     'rgba(91,79,232,0.5)',
    borderRadius:    12,
    paddingVertical: 13,
    paddingHorizontal: 32,
    width:           '100%',
    alignItems:      'center',
    marginBottom:    16,
  },
  secondaryButtonText: { color: ink.lavender, fontSize: 15, fontWeight: '600' },
  hint: { color: ink.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
});
