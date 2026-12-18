export function backoffDelayMs(
  retry: number,
  baseMs: number,
  random: () => number = Math.random
): number {
  const ceiling = baseMs * 2 ** retry;
  return Math.round(ceiling / 2 + (random() * ceiling) / 2);
}
