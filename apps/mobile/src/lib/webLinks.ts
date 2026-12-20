import { Alert, Linking } from 'react-native';
import { webBase as base } from './webBase';

export async function openWebPage(page: 'purchase' | 'upgrade') {
  const override = page === 'purchase' ? process.env.EXPO_PUBLIC_PURCHASE_URL : process.env.EXPO_PUBLIC_UPGRADE_URL;
  const url = override && !override.includes('.example/')
    ? override
    : base && base + (page === 'purchase' ? '/#pricing' : '/dashboard/upgrade');
  if (!url || !(url.startsWith('https://') || (__DEV__ && url.startsWith('http://')))) {
    Alert.alert('Link unavailable', 'Open the KDeck website on your desktop to view plans.');
    return;
  }
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Could not open browser', 'Open the KDeck website on your desktop to view plans.');
  }
}
