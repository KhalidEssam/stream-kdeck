import { AccountHelp } from '../components/AccountHelp';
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

interface Props {
  onRequestActivation: () => void;
  onSwitchAccount: () => void;
  onChangeAgent: () => void;
}

export function LicenseGateScreen({ onRequestActivation, onSwitchAccount, onChangeAgent }: Props) {
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.inner}>
        <Brand />
        <SignalArt />
        <Text style={styles.title}>Desktop license inactive</Text>
        <Text style={styles.body}>
          Open KDeck Agent on your computer and enter your existing license key. Use the same KDeck account on both devices.
        </Text>

        <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={onRequestActivation}>
          <Text style={styles.primaryButtonText}>Open activation on desktop</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={styles.secondaryButton} onPress={onChangeAgent}>
          <Text style={styles.secondaryButtonText}>Choose another desktop</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={styles.secondaryButton} onPress={onSwitchAccount}>
          <Text style={styles.secondaryButtonText}>Switch account</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>You can sign in with a code sent to your account email.</Text>
        <AccountHelp />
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
