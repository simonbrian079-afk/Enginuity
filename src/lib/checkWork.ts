import { parseSI } from './labSolver';

/** Marks one answer (1 % tolerance) and names the likely mistake without giving the value away. */
export function mark(given: string, truth: number): { ok: boolean; note: string } {
  const g = parseSI(given);
  if (g === null) return { ok: false, note: 'Not a number.' };
  const near = (v: number) => Math.abs(g - v) <= Math.max(Math.abs(v) * 0.01, 1e-9);
  if (near(truth)) return { ok: true, note: 'Correct.' };
  if (near(-truth)) return { ok: false, note: 'Right size, wrong sign. Check the direction you assumed.' };
  if (near(truth * 1000) || near(truth / 1000)) return { ok: false, note: 'Out by 1000. Check kΩ, mA and mV.' };
  return { ok: false, note: Math.abs(g) > Math.abs(truth) ? 'Too large.' : 'Too small.' };
}
