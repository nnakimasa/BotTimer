import type { SecureBox } from './credentials';

// 開発用のブラウザ表示だけで使う。値は保存せず、ページを閉じると消える。
const memory = new Map<string, string>();

export const secureBox: SecureBox = {
  get: async key => memory.get(key) ?? null,
  set: async (key, value) => { memory.set(key, value); },
  remove: async key => { memory.delete(key); },
};
