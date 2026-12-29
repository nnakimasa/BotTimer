import type { FailureKind } from './apiResult';

export type RetryResult = { ok: true } | { ok: false; kind: FailureKind } | { ok: false; cancelled: true };

export const RETRY_DELAYS_MS = [5000, 15000]; // 1回目の後と、2回目の後に待つ時間。合計3回

export async function runWithRetry(
  send: () => Promise<void>,
  opts: {
    kindOf: (e: unknown) => FailureKind;
    canRetry: (kind: FailureKind) => boolean;
    isCancelled: () => boolean;
    sleep: (ms: number) => Promise<void>;
    delays?: readonly number[];
  },
): Promise<RetryResult> {
  const delays = opts.delays ?? RETRY_DELAYS_MS;
  for (let i = 0; ; i++) {
    if (opts.isCancelled()) return { ok: false, cancelled: true };
    try {
      await send();
      return { ok: true };
    } catch (e) {
      const kind = opts.kindOf(e);
      if (opts.isCancelled()) return { ok: false, cancelled: true };
      if (i >= delays.length || !opts.canRetry(kind)) return { ok: false, kind };
      await opts.sleep(delays[i]);
    }
  }
}
