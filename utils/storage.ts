import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadCredentials, writeCredentials } from './credentials';
import { secureBox } from './secureBox';

export type DeviceAction = 'on' | 'off' | 'none';

export interface Settings {
  token: string;
  secret: string;
  deviceId: string;
  deviceName: string;
  initialSeconds: number;
  quickAdjustSeconds: number;
  warningSeconds: number;
  lockMode: boolean;
  intervalSeconds: number;
  startAction: DeviceAction;
  endAction: DeviceAction;
  demoMode: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  token: '',
  secret: '',
  deviceId: '',
  deviceName: '',
  initialSeconds: 60 * 60,        // 1時間
  quickAdjustSeconds: 5 * 60,     // 5分
  warningSeconds: 5 * 60,         // 5分
  lockMode: false,
  intervalSeconds: 15 * 60,       // 15分
  startAction: 'on',
  endAction: 'off',
  demoMode: false,
};

const SETTINGS_KEY = 'settings';
const END_TIME_KEY = 'end_time';

// 旧形式（*Minutes）から新形式（*Seconds）への自動移行。
// 既存のローカルデータを失わせず、初回読み込み時に変換して保存し直す。
function migrateLegacyMinutes(raw: Record<string, unknown>): Record<string, unknown> {
  const migrated = { ...raw };
  const pairs: Array<[string, string]> = [
    ['initialMinutes', 'initialSeconds'],
    ['quickAdjustMinutes', 'quickAdjustSeconds'],
    ['warningMinutes', 'warningSeconds'],
    ['intervalMinutes', 'intervalSeconds'],
  ];
  for (const [oldKey, newKey] of pairs) {
    if (migrated[newKey] === undefined && typeof migrated[oldKey] === 'number') {
      migrated[newKey] = (migrated[oldKey] as number) * 60;
    }
    delete migrated[oldKey];
  }
  return migrated;
}

const savePlain = (plain: Record<string, unknown>) =>
  AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(plain));

// 読み書きを1つずつ順番に行う（トークンの移し替えと保存が重ならないように）
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => {});
  return next;
}

// 安全な場所を読めないときは例外を投げる。空のトークンとして扱うと、保存で上書きしてしまうため。
export function getSettings(): Promise<Settings> {
  return inOrder(async () => {
    const text = await AsyncStorage.getItem(SETTINGS_KEY);
    const raw = text ? migrateLegacyMinutes(JSON.parse(text)) : null;
    const credentials = await loadCredentials(raw, secureBox, savePlain);
    return { ...DEFAULT_SETTINGS, ...raw, ...credentials };
  });
}

// トークンとシークレットは安全な場所へ、それ以外は通常の保存場所へ。平文の側には書かない。
export function saveSettings(s: Settings): Promise<void> {
  return inOrder(async () => {
    const { token, secret, ...plain } = s;
    await writeCredentials(secureBox, { token, secret });
    await savePlain(plain);
  });
}

export function clearCredentials(): Promise<void> {
  return inOrder(async () => {
    const text = await AsyncStorage.getItem(SETTINGS_KEY);
    if (text) {
      const { token: _t, secret: _s, ...plain } = JSON.parse(text);
      await savePlain(plain);
    }
    await writeCredentials(secureBox, { token: '', secret: '' });
  });
}

// 終了・停止の操作のうち、まだ成功していないもの。アプリが途中で止まっても忘れないように残す。
export interface PendingAction { deviceId: string; action: Exclude<DeviceAction, 'none'>; demoMode: boolean }
const PENDING_KEY = 'pending_action';

export async function getPendingAction(): Promise<PendingAction | null> {
  const raw = await AsyncStorage.getItem(PENDING_KEY);
  return raw ? JSON.parse(raw) : null;
}
export async function setPendingAction(p: PendingAction | null): Promise<void> {
  if (p) await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(p));
  else await AsyncStorage.removeItem(PENDING_KEY);
}

// 「はじめに読むこと」を確認したか。大事な文を変えたら番号を上げると、もう一度出る。
const NOTICE_KEY = 'notice_seen';
const NOTICE_VERSION = '1';
export async function isNoticeSeen(): Promise<boolean> {
  return (await AsyncStorage.getItem(NOTICE_KEY)) === NOTICE_VERSION;
}
export async function markNoticeSeen(): Promise<void> {
  await AsyncStorage.setItem(NOTICE_KEY, NOTICE_VERSION);
}

export async function getEndTime(): Promise<number | null> {
  const raw = await AsyncStorage.getItem(END_TIME_KEY);
  return raw ? parseInt(raw, 10) : null;
}

export async function setEndTime(t: number): Promise<void> {
  await AsyncStorage.setItem(END_TIME_KEY, t.toString());
}

export async function clearEndTime(): Promise<void> {
  await AsyncStorage.removeItem(END_TIME_KEY);
}

const INTERVAL_END_TIME_KEY = 'interval_end_time';

export async function getIntervalEndTime(): Promise<number | null> {
  const raw = await AsyncStorage.getItem(INTERVAL_END_TIME_KEY);
  return raw ? parseInt(raw, 10) : null;
}

export async function setIntervalEndTime(t: number): Promise<void> {
  await AsyncStorage.setItem(INTERVAL_END_TIME_KEY, t.toString());
}

export async function clearIntervalEndTime(): Promise<void> {
  await AsyncStorage.removeItem(INTERVAL_END_TIME_KEY);
}
