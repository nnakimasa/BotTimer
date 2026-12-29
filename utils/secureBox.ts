import * as SecureStore from 'expo-secure-store';
import type { SecureBox } from './credentials';

// iPhone は Keychain、Android は暗号化した保存場所。この端末でだけ、ロックを解除している間だけ読める。
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const secureBox: SecureBox = {
  get: key => SecureStore.getItemAsync(key, options),
  set: (key, value) => SecureStore.setItemAsync(key, value, options),
  remove: key => SecureStore.deleteItemAsync(key, options),
};
