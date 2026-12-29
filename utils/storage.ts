import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadCredentials, writeCredentials } from './credentials';
import { secureBox } from './secureBox';
import { cleanSettings, DeviceAction, migrateLegacyMinutes, parseRecord, parseTarget, Settings, TimerTarget } from './settingsData';

export * from './settingsData';

const SETTINGS_KEY = 'settings';
const END_TIME_KEY = 'end_time';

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
    const saved = parseRecord(await AsyncStorage.getItem(SETTINGS_KEY));
    const raw = saved && migrateLegacyMinutes(saved);
    const credentials = await loadCredentials(raw, secureBox, savePlain);
    return { ...cleanSettings(raw), ...credentials };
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
    const { token: _t, secret: _s, ...plain } = parseRecord(await AsyncStorage.getItem(SETTINGS_KEY)) ?? {};
    await savePlain(plain);
    await writeCredentials(secureBox, { token: '', secret: '' });
  });
}

// 終了・停止の操作のうち、まだ成功していないもの。アプリが途中で止まっても忘れないように残す。
export interface PendingAction { deviceId: string; action: Exclude<DeviceAction, 'none'>; demoMode: boolean }
const PENDING_KEY = 'pending_action';

export async function getPendingAction(): Promise<PendingAction | null> {
  const t = parseTarget(await AsyncStorage.getItem(PENDING_KEY));
  return t && t.action !== 'none' ? { ...t, action: t.action } : null;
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

// 終了時刻と、終わったときに操作する機器を、一緒に残す
const TARGET_KEY = 'timer_target';
export async function saveRunningTimer(endTime: number, target: TimerTarget): Promise<void> {
  await AsyncStorage.multiSet([[TARGET_KEY, JSON.stringify(target)], [END_TIME_KEY, endTime.toString()]]);
}

export async function getTimerTarget(): Promise<TimerTarget | null> {
  return parseTarget(await AsyncStorage.getItem(TARGET_KEY));
}

export async function clearEndTime(): Promise<void> {
  await AsyncStorage.multiRemove([END_TIME_KEY, TARGET_KEY]);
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
