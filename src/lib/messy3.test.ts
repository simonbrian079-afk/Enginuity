import { describe, expect, it } from 'vitest';
import { solveDigital } from './digitalSolve';
import { solveEngineering } from './engSolve';
import { solveEM } from './emSolve';
import { solveComplex } from './complexSolve';
import { solveCalculus } from './calcSolve';

const has = (r: { answer: string } | null, text: string | RegExp) =>
  typeof text === 'string' ? expect(r?.answer ?? 'DECLINED').toContain(text) : expect(r?.answer ?? 'DECLINED').toMatch(text);

describe('round three', () => {
  it('xor in words', () => has(solveDigital('truth table for A xor B'), '2 of 4 rows give 1'));
  it('or in words', () => has(solveDigital('simplify A or B'), /^F = (A \+ B|B \+ A)$/));
  it('and in words', () => has(solveDigital('simplify A and B'), 'F = AB'));
  it('and followed by an instruction', () => has(solveDigital('simplify A + AB and draw the circuit'), 'F = A'));
  it('nand is declined', () => expect(solveDigital('simplify A nand B')).toBeNull());
  it('conjugate', () => has(solveComplex('conjugate of 3+4i'), 'conj = 3 - 4i'));
  it('op amp with spaces and no equals', () => has(solveEngineering('op amp non inverting gain Rf 90k R1 10k'), 'Gain = 10'));
  it('bjt without equals signs', () => has(solveEngineering('BJT voltage divider bias Vcc 12 V R1 47k R2 10k RC 2.2k RE 1k beta 100'), 'VCE = 7.87'));
  it('three phase is not misread', () => has(solveEngineering('three phase load 400 V line voltage 10 kW power factor 0.8 lagging find line current'), 'IL = 18.04 A'));
  it('transformer rating as a slash', () => has(solveEngineering('transformer 11000/415 V, 500 kVA, find turns ratio'), '26.5'));
  it('transformer rating in kV', () => has(solveEngineering('11 kV/415 V transformer find the turns ratio'), '26.5'));
  it('electron radius', () => has(solveEM('electron moving at 2e6 m/s in a 0.5 T field find radius'), /22\.7/));
  it('dy/dx if', async () => has(await solveCalculus('find dy/dx if y = ln(x^2+1)'), '2*x'));
  it('dy/dt uses t', async () => has(await solveCalculus('find dy/dt if y = t^3'), '3*t^2'));
});