// src/lib/fmt.ts
// Number formatting shared by the circuit solvers.

/** Up to 4 significant figures, never in e-notation for everyday sizes: 0.000256 not 2.56e-4. */
export function num(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (n === 0 || Object.is(n, -0)) return '0';
  return Number(n.toPrecision(4)).toString();
}

/**
 * A value with a sensible prefix for the final answer: 6.25 kΩ, 2.4 mA, 12 V.
 * Values below `milliBelow` are shown in milli, micro or nano units.
 */
export function eng(n: number, unit: string, milliBelow = 0.1): string {
  if (!Number.isFinite(n)) return `${n} ${unit}`;
  if (n === 0 || Object.is(n, -0)) return `0 ${unit}`;
  const a = Math.abs(n);
  if (a >= 1e6) return `${num(n / 1e6)} M${unit}`;
  if (a >= 1e3) return `${num(n / 1e3)} k${unit}`;
  if (a >= milliBelow) return `${num(n)} ${unit}`;
  if (a >= 1e-3) return `${num(n * 1e3)} m${unit}`;
  if (a >= 1e-6) return `${num(n * 1e6)} µ${unit}`;
  return `${num(n * 1e9)} n${unit}`;
}

/** The same prefix for a whole group of values, so a list reads 0.12 A, 0.06 A and not 0.12 A, 60 mA. */
export function engGroup(values: number[], unit: string, milliBelow = 0.1): string[] {
  const max = Math.max(0, ...values.map((v) => (Number.isFinite(v) ? Math.abs(v) : 0)));
  let scale = 1;
  let prefix = '';
  if (max >= 1e6) [scale, prefix] = [1e6, 'M'];
  else if (max >= 1e3) [scale, prefix] = [1e3, 'k'];
  else if (max >= milliBelow || max === 0) [scale, prefix] = [1, ''];
  else if (max >= 1e-3) [scale, prefix] = [1e-3, 'm'];
  else if (max >= 1e-6) [scale, prefix] = [1e-6, 'µ'];
  else [scale, prefix] = [1e-9, 'n'];
  return values.map((v) => `${num(v / scale)} ${prefix}${unit}`);
}