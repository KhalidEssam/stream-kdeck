import { AccountHelp } from '../components/AccountHelp';
import React from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Brand, SignalArt } from '../components/Brand';
import { ink } from '../theme';

interface Props {
  error: string | null;
  local?: boolean;
  address: string;
  onAddress: (address: string) => void;
  onConnect: () => void;
  remoteDesktops?: string[];
  onRemote?: (desktop: string) => void;
  onRetry: () => void;
  onSwitchAccount: () => void;
}

export function PairingScreen({ error, local, remoteDesktops, onRemote, address, onAddress, onConnect, onRetry, onSwitchAccount }: Props) {
  return (
    <SafeAreaView style={styles.canvas}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.canvas} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
          <Brand size={28} />
          <SignalArt />
          <View style={styles.row}>
            {!error && <ActivityIndicator color={ink.lavender} />}
            <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">
              {error ? 'Desktop not found' : 'Finding your desktop…'}
            </Text>
          </View>
          <Text style={styles.body}>Open KDeck Agent on your desktop and connect both devices to the same Wi-Fi network.</Text>
          {error && <>
            <Text style={styles.error} selectable>{error}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={onRetry} style={styles.secondary}>
              <Text style={styles.action}>Search again</Text>
            </TouchableOpacity>
          </>}
          {!local && onRemote && !!remoteDesktops?.length && <>
            <Text style={styles.label}>Away from home?</Text>
            <Text style={styles.body}>Enable remote access in the KDeck Agent tray before leaving. Keep your PC awake and unlocked.</Text>
            {remoteDesktops.map(id => (
              <TouchableOpacity key={id} accessibilityRole="button" style={styles.secondary}
                onPress={() => onRemote(id)}>
                <Text style={styles.action}>Connect remotely · {id.slice(-8)}</Text>
              </TouchableOpacity>
            ))}
          </>}
          <Text style={styles.label}>Connect manually</Text>
          <Text style={styles.body}>Enter the address shown in KDeck Agent.</Text>
          <TextInput style={styles.input} value={address} onChangeText={onAddress}
            accessibilityLabel="Desktop address and port" placeholder="192.168.1.10:3001"
            placeholderTextColor={ink.muted} autoCapitalize="none" autoCorrect={false}
            returnKeyType="done" onSubmitEditing={onConnect}/>
          <TouchableOpacity accessibilityRole="button" style={styles.primary} onPress={onConnect}>
            <Text style={styles.action}>Connect</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={onSwitchAccount} style={styles.secondary}>
            <Text style={styles.action}>{local ? 'Back to start' : 'Switch account'}</Text>
          </TouchableOpacity>
          <AccountHelp />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: ink.canvas },
  inner: { flexGrow: 1, justifyContent: 'center', width: '100%', maxWidth: 480, alignSelf: 'center', padding: 24, gap: 12 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  title: { flex: 1, color: ink.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  body: { color: ink.body, fontSize: 15, lineHeight: 22 },
  error: { color: ink.danger, fontSize: 14 },
  label: { color: ink.text, fontWeight: '700', fontSize: 19, marginTop: 16 },
  input: { color: ink.text, backgroundColor: ink.panel, borderWidth: 1, borderColor: ink.field, borderRadius: 10, padding: 14, fontSize: 16 },
  primary: { alignItems: 'center', padding: 14, borderRadius: 10, backgroundColor: ink.violet },
  secondary: { alignItems: 'center', padding: 14, borderRadius: 10, backgroundColor: ink.key },
  action: { color: ink.text, fontWeight: '700', fontSize: 16 },
});
