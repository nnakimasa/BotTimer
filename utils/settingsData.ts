// 保存した設定と、進行中のタイマーの記録の形。部品に頼らないので、このファイルだけで試験できる。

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

export function parseRecord(text: string | null): Record<string, unknown> | null {
  if (text === null) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  } catch {
    return {}; // 壊れていても null にはしない。null は「入れた直後」の意味で、トークンが消えるため
  }
}

// 旧形式（*Minutes）から新形式（*Seconds）への自動移行。
export function migrateLegacyMinutes(raw: Record<string, unknown>): Record<string, unknown> {
  const migrated = { ...raw };
  for (const name of ['initial', 'quickAdjust', 'warning', 'interval']) {
    const old = migrated[`${name}Minutes`];
    if (migrated[`${name}Seconds`] === undefined && typeof old === 'number') migrated[`${name}Seconds`] = old * 60;
    delete migrated[`${name}Minutes`];
  }
  return migrated;
}

// 形の違う値は、初期値に戻す
export function cleanSettings(raw: Record<string, unknown> | null): Settings {
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const [key, initial] of Object.entries(DEFAULT_SETTINGS)) {
    const v = raw?.[key];
    if (typeof v !== typeof initial) continue;
    if (typeof v === 'number' && !(Number.isFinite(v) && v >= 0)) continue;
    if (key.endsWith('Action') && v !== 'on' && v !== 'off' && v !== 'none') continue;
    out[key] = v;
  }
  return out as unknown as Settings;
}

// タイマーを始めたときの相手と、終わったときの操作。途中で設定を変えても、始めた機器を操作するために残す。
export interface TimerTarget { deviceId: string; action: DeviceAction; demoMode: boolean }

export const targetOf = (s: Settings): TimerTarget =>
  ({ deviceId: s.deviceId, action: s.endAction, demoMode: s.demoMode });

export function parseTarget(text: string | null): TimerTarget | null {
  const v = parseRecord(text);
  if (!v || typeof v.deviceId !== 'string' || (v.action !== 'on' && v.action !== 'off' && v.action !== 'none')) return null;
  return { deviceId: v.deviceId, action: v.action, demoMode: v.demoMode === true };
}

// 終了時刻を過ぎてから開いたとき、自動で操作してよいか。
// 切るのは安全な側なので、いつでも行う。入れるのは、時間がたつと思わぬときに動き出すので、5分まで。
export function mayCatchUp(action: DeviceAction, lateMs: number): boolean {
  return action !== 'on' || lateMs <= 5 * 60 * 1000;
}
