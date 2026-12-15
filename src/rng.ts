/** Mulberry32 step. Returns the next uint32 state. */
export function rngStep(state: number): number {
  let a = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

export function rngFloat(state: number): { value: number; next: number } {
  const next = rngStep(state);
  return { value: next / 4294967296, next };
}
