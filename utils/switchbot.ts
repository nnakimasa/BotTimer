import { DeviceAction } from './storage';
import { checkResponse, SwitchBotError } from './apiResult';
import { signRequest } from './sign';

// EXPO_PUBLIC_TEST_API は、クラウドの自動試験だけで使う偽物の接続先（app.config.js が、配る物への混入を止める）
const BASE_URL = process.env.EXPO_PUBLIC_TEST_API || 'https://api.switch-bot.com/v1.1';

export type DeviceCategory = 'supported' | 'infrared' | 'unsupported';

export interface SwitchBotDevice {
  deviceId: string;
  deviceName: string;
  deviceType: string;
  isInfrared: boolean;
  category: DeviceCategory;
}

// turnOn / turnOff の双方を素直にサポートする物理デバイス。
// SwitchBot API v1.1 で「電源/動作の入切」が自然に対応する deviceType のみを含める。
export const SUPPORTED_DEVICE_TYPES: ReadonlySet<string> = new Set([
  'Plug',
  'Plug Mini (US)',
  'Plug Mini (JP)',
  'Relay Switch 1',
  'Relay Switch 1PM',
  'Relay Switch 2PM',
  'Color Bulb',
  'Strip Light',
  'Strip Light 3',
  'Ceiling Light',
  'Ceiling Light Pro',
  'Floor Lamp',
  'Humidifier',
  'Humidifier2',
  'Air Purifier',
  'Air Purifier Table',
  'Battery Circulator Fan',
  'Circulator Fan',
]);

// 赤外線リモコン経由のデバイス。動作保証はしないが、ユーザーが望めば一覧に表示する。
export const SUPPORTED_REMOTE_TYPES: ReadonlySet<string> = new Set([
  'Light',
  'Fan',
  'DIY Fan',
  'Air Conditioner',
  'DIY Air Conditioner',
  'TV',
  'IPTV',
  'Set Top Box',
  'DVD',
  'Speaker',
  'Air Purifier',
  'DIY Air Purifier',
  'Water Heater',
  'DIY Water Heater',
  'Vacuum Cleaner',
  'DIY Vacuum Cleaner',
  'Others',
]);

function buildHeaders(token: string, secret: string) {
  const t = Date.now().toString();
  const nonce = Math.random().toString(36).substring(2, 15);
  return {
    Authorization: token,
    sign: signRequest(token, secret, t, nonce),
    t,
    nonce,
    'Content-Type': 'application/json',
  };
}

const TIMEOUT_MS = 10000;

async function request(path: string, token: string, secret: string, body?: object): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: buildHeaders(token, secret),
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => null);
    if (ctrl.signal.aborted) throw new SwitchBotError('timeout', 'timeout');
    checkResponse(res.status, json);
    return json;
  } catch (e) {
    if (ctrl.signal.aborted) throw new SwitchBotError('timeout', 'timeout');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function sendCommand(
  token: string,
  secret: string,
  deviceId: string,
  command: string,
): Promise<void> {
  await request(`/devices/${deviceId}/commands`, token, secret, {
    command, parameter: 'default', commandType: 'command',
  });
}

// デモモード用に少し遅延を入れて API 通信を模倣する
function delayMs(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// 'none' のときは API 呼び出しを行わない。エラー処理は呼び出し側に委ねる。
// demoMode が true のときは API を叩かず成功扱い（審査用）。
export async function runAction(
  token: string,
  secret: string,
  deviceId: string,
  action: DeviceAction,
  demoMode = false,
): Promise<void> {
  if (action === 'none') return;
  if (demoMode) {
    await delayMs(300);
    return;
  }
  if (!token || !secret || !deviceId) throw new SwitchBotError('setup', 'missing settings');
  await sendCommand(token, secret, deviceId, action === 'on' ? 'turnOn' : 'turnOff');
}

function classify(deviceType: string, isInfrared: boolean): DeviceCategory {
  if (isInfrared) {
    return SUPPORTED_REMOTE_TYPES.has(deviceType) ? 'infrared' : 'unsupported';
  }
  return SUPPORTED_DEVICE_TYPES.has(deviceType) ? 'supported' : 'unsupported';
}

// デモモードで表示する架空デバイス。審査員が「選択」ボタンを試せるようにする。
const DEMO_DEVICES: SwitchBotDevice[] = [
  {
    deviceId: 'DEMO-PLUG-MINI-001',
    deviceName: 'Demo Plug Mini',
    deviceType: 'Plug Mini (JP)',
    isInfrared: false,
    category: 'supported',
  },
];

export async function getDevices(
  token: string,
  secret: string,
  demoMode = false,
): Promise<SwitchBotDevice[]> {
  if (demoMode) {
    await delayMs(300);
    return DEMO_DEVICES;
  }
  const json = await request('/devices', token, secret);

  // 形の違う返事を、そのまま画面に渡さない
  const rows = <K extends string>(v: unknown, typeKey: K) => (Array.isArray(v) ? v : [])
    .filter(d => typeof d?.deviceId === 'string' && typeof d?.deviceName === 'string')
    .map(d => ({ deviceId: d.deviceId, deviceName: d.deviceName, [typeKey]: String(d[typeKey] ?? '') }) as Record<K | 'deviceId' | 'deviceName', string>);
  const physical = rows(json.body?.deviceList, 'deviceType');
  const infrared = rows(json.body?.infraredRemoteList, 'remoteType');

  const physicalDevices: SwitchBotDevice[] = physical.map(d => ({
    deviceId: d.deviceId,
    deviceName: d.deviceName,
    deviceType: d.deviceType,
    isInfrared: false,
    category: classify(d.deviceType, false),
  }));
  const infraredDevices: SwitchBotDevice[] = infrared.map(d => ({
    deviceId: d.deviceId,
    deviceName: d.deviceName,
    deviceType: d.remoteType,
    isInfrared: true,
    category: classify(d.remoteType, true),
  }));

  return [...physicalDevices, ...infraredDevices];
}
