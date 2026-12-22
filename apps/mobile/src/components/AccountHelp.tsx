import React, { createContext, useContext } from 'react';
import { Alert, Linking, Text, TouchableOpacity, View } from 'react-native';
import { ink } from '../theme';
import { webBase } from '../lib/webBase';
import { currentUserId } from '../lib/auth';

export const ClearAccountContext = createContext<() => Promise<void>>(async () => {});

export function AccountHelp() {
  const clear = useContext(ClearAccountContext);
  const open = async () => {
    try {
      if (!webBase) throw new Error();
      if (currentUserId()) await clear();
      await Linking.openURL(webBase + '/delete-account');
    } catch {
      Alert.alert('Account help', 'Check your connection and open kdeck.rwaq.app/delete-account. If local cleanup failed, clear KDeck storage in Android Settings.');
    }
  };
  return <View style={{ alignItems: 'center', paddingVertical: 6 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
      {([['privacy', 'Privacy policy'], ['terms', 'Terms of service']] as const).map(([path, label]) => (
        <TouchableOpacity key={path} accessibilityRole="link"
          style={{ minHeight: 48, paddingHorizontal: 10, justifyContent: 'center' }}
          onPress={() => void Linking.openURL((webBase || 'https://kdeck.rwaq.app') + '/' + path)
            .catch(() => Alert.alert(label, 'Open kdeck.rwaq.app/' + path + ' in your browser.'))}>
          <Text style={{ color: ink.lavender, fontWeight: '600' }}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
    {webBase && <TouchableOpacity accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}
      onPress={() => void Linking.openURL(webBase + '/app/setup').catch(() => Alert.alert('Setup', 'Open kdeck.rwaq.app/app/setup in your browser.'))}>
      <Text style={{ color: ink.lavender, fontWeight: '600' }}>Desktop setup guide</Text>
    </TouchableOpacity>}
    <TouchableOpacity accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}
      onPress={() => currentUserId() ? Alert.alert('Continue to account deletion?',
        'Continuing signs out this phone, stops Live and forgets saved desktops here. Deletion requires a separate email code and confirmation on the website.',
        [{ text: 'Cancel', style: 'cancel' }, { text: 'Continue', onPress: () => void open() }]) : void open()}>
      <Text style={{ color: ink.lavender, fontWeight: '600' }}>Delete account</Text>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}
      onPress={() => void Linking.openURL('mailto:support@kdeck.rwaq.app')
        .catch(() => Alert.alert('Account help', 'Email support@kdeck.rwaq.app'))}>
      <Text style={{ color: ink.muted }}>Contact support</Text>
    </TouchableOpacity>
  </View>;
}
