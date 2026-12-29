import { Alert, Linking } from 'react-native';

export const SUPPORT_URL = 'https://nnakimasa.github.io/bottimer-privacy/support.html';
export const PRIVACY_URL = 'https://nnakimasa.github.io/bottimer-privacy/';

export function openLink(url: string): void {
  Linking.openURL(url).catch(() => Alert.alert('ページを開けませんでした', url));
}
