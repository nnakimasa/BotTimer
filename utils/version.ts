export function isNewer(candidate: string, current: string): boolean {
  const ok = /^\d+\.\d+\.\d+$/;
  if (!ok.test(candidate) || !ok.test(current)) return false;
  const a = candidate.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
