// SwitchBot API の返事の見分け方。画面や部品に頼らないので、このファイルだけで試験できる。

export type FailureKind = 'setup' | 'late' | 'auth' | 'limit' | 'offline' | 'device' | 'timeout' | 'network' | 'server';

export class SwitchBotError extends Error {
  kind: FailureKind;
  constructor(kind: FailureKind, detail: string) {
    super(detail);
    this.name = 'SwitchBotError';
    this.kind = kind;
  }
}

// SwitchBot は、機器が動かなかったときも HTTP 200 を返し、本文の statusCode で失敗を知らせる。
// 成功は statusCode が 100 のときだけ。
export function checkResponse(httpStatus: number, body: unknown): void {
  if (httpStatus === 401 || httpStatus === 403) throw new SwitchBotError('auth', `HTTP ${httpStatus}`);
  if (httpStatus === 429) throw new SwitchBotError('limit', 'HTTP 429');
  if (httpStatus < 200 || httpStatus >= 300) throw new SwitchBotError('server', `HTTP ${httpStatus}`);
  const code = body && typeof body === 'object' ? (body as { statusCode?: unknown }).statusCode : undefined;
  if (code === 100) return;
  if (code === 161 || code === 171) throw new SwitchBotError('offline', `statusCode ${code}`);
  if (code === 151 || code === 152 || code === 160) throw new SwitchBotError('device', `statusCode ${code}`);
  throw new SwitchBotError('server', `statusCode ${String(code)}`);
}

export function failureKind(e: unknown): FailureKind {
  return e instanceof SwitchBotError ? e.kind : 'network';
}

// 1日の上限を超えたときも SwitchBot は Unauthorized を返すため、auth は両方の可能性を伝える。
export function failureMessage(kind: FailureKind): string {
  switch (kind) {
    case 'setup': return '設定にトークンか機器がありません。設定を確かめてください。';
    case 'late': return '終了時刻を過ぎてからアプリを開いたので、自動では入れませんでした。';
    case 'auth': return 'トークンとシークレットが違うか、SwitchBot の1日の利用上限を超えています。';
    case 'limit': return 'SwitchBot の利用上限を超えています。時間をおいて試してください。';
    case 'offline': return '機器かハブがオフラインです。電源と Wi-Fi を確かめてください。';
    case 'device': return 'この機器を操作できません。設定で機器を選び直してください。';
    case 'timeout': return 'SwitchBot から返事がありません。通信を確かめてください。';
    case 'network': return '通信できません。Wi-Fi などの接続を確かめてください。';
    case 'server': return 'SwitchBot 側で問題が起きています。';
  }
}

// 赤外線リモコンの ID は「02-202008110034-13」の形。実物の機器の ID にはハイフンが無い。
export function isInfraredId(deviceId: string): boolean {
  return /^\d{2}-\d+-\d+$/.test(deviceId);
}

// 自動でもう一度送ってよい失敗か。
// 赤外線はオンとオフが同じ信号の機器があり、届いたか分からないまま送り直すと、逆にオンになりうる。
export function canRetry(kind: FailureKind, infrared: boolean): boolean {
  if (kind === 'setup' || kind === 'late' || kind === 'auth' || kind === 'limit' || kind === 'device') return false;
  if (infrared) return kind === 'offline';
  return true;
}
