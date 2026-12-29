import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import appConfig from '../app.json';
import { isNewer } from './version';

export const APP_VERSION: string = appConfig.expo.version;

const VERSION_URL = 'https://nnakimasa.github.io/BotTimer/version.json';
export const DOWNLOAD_URL = 'https://nnakimasa.github.io/BotTimer/';
const MUTED_KEY = 'update_muted_version';

export interface UpdateInfo { version: string; muted: boolean }

// Android は自分のページから配っているので、新しい版を知らせる。iPhone は App Store に任せる。
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  if (Platform.OS !== 'android') return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(VERSION_URL, { signal: ctrl.signal });
    if (!res.ok) return null;
    const latest: unknown = (await res.json())?.android;
    if (typeof latest !== 'string' || !isNewer(latest, APP_VERSION)) return null;
    return { version: latest, muted: (await AsyncStorage.getItem(MUTED_KEY)) === latest };
  } catch {
    return null; // 調べられなくても、タイマーの邪魔をしない
  } finally {
    clearTimeout(timer);
  }
}

export async function muteUpdate(version: string): Promise<void> {
  await AsyncStorage.setItem(MUTED_KEY, version);
}
