// トークンとシークレットの置き場所の決まり。保存の部品は外から渡すので、このファイルだけで試験できる。

export interface SecureBox {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}
export interface Credentials { token: string; secret: string }

const TOKEN_KEY = 'switchbot_token';
const SECRET_KEY = 'switchbot_secret';

export async function writeCredentials(box: SecureBox, c: Credentials): Promise<void> {
  for (const [key, value] of [[TOKEN_KEY, c.token], [SECRET_KEY, c.secret]] as const) {
    if (value) await box.set(key, value);
    else await box.remove(key);
  }
}

export async function readCredentials(box: SecureBox): Promise<Credentials> {
  return { token: (await box.get(TOKEN_KEY)) ?? '', secret: (await box.get(SECRET_KEY)) ?? '' };
}

// 設定の記録（raw）からトークンを取り出す。1.0.0 の平文の値が残っていれば、安全な場所へ移す。
// 書いた値を読み直して一致したときだけ、savePlain で平文の側から消す。失敗したら平文を残し、次の起動でやり直す。
export async function loadCredentials(
  raw: Record<string, unknown> | null,
  box: SecureBox,
  savePlain: (withoutSecrets: Record<string, unknown>) => Promise<void>,
): Promise<Credentials> {
  if (!raw) {
    // 設定の記録が無い＝入れた直後。iPhone はアプリを消しても安全な場所の値が残ることがあるので、消す。
    await writeCredentials(box, { token: '', secret: '' });
    return { token: '', secret: '' };
  }
  if (!('token' in raw) && !('secret' in raw)) return readCredentials(box);

  const old: Credentials = {
    token: typeof raw.token === 'string' ? raw.token : '',
    secret: typeof raw.secret === 'string' ? raw.secret : '',
  };
  try {
    await writeCredentials(box, old);
    const back = await readCredentials(box);
    if (back.token === old.token && back.secret === old.secret) {
      const { token: _t, secret: _s, ...rest } = raw;
      await savePlain(rest);
    }
  } catch {
    // 平文を残したまま、今回は古い値で動かす
  }
  return old;
}
