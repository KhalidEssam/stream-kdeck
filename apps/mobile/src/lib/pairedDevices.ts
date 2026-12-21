import * as SecureStore from 'expo-secure-store';

const indexKey = (id: string) => 'kdeck.desktops.' + id;

export function desktops(id: string) {
  const data = JSON.parse(SecureStore.getItem(indexKey(id)) ?? '[]');
  if (!Array.isArray(data) || data.some(item => typeof item !== 'string' || !/^[a-f0-9]{64}$/i.test(item))) {
    throw new Error('Invalid pairing index');
  }
  return data as string[];
}

export function indexDesktop(id: string, desktop: string) {
  const list = desktops(id);
  if (!list.includes(desktop)) SecureStore.setItem(indexKey(id), JSON.stringify([...list,desktop]), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function forgetDesktops(id: string) {
  for (const desktop of desktops(id)) await SecureStore.deleteItemAsync('kdeck.phone.' + id + '.' + desktop);
  await SecureStore.deleteItemAsync(indexKey(id));
}
