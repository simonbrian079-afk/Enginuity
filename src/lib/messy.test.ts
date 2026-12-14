import { describe, expect, it } from 'vitest';
import { solveDigital } from './digitalSolve';
import { solveEngineering } from './engSolve';
import { solveEM } from './emSolve';
import { solveComplex } from './complexSolve';
import { solveCalculus } from './calcSolve';

const has = (r: { answer: string } | null, text: string) => expect(r?.answer ?? 'DECLINED').toContain(text);

describe('messy phrasings', () => {
  it('field swing', () => has(solveEM('50 turns, area 0.01 m2, field rises from 0.2 T to 0.8 T in 2 s. Find the induced emf'), '150 mV'));
  it('residue at a complex point', () => has(solveComplex('residue of 1/(z^2+4z+5) at z = -2 + i'), '-0.5i'));
  it('phasor sum', () => { const r = solveComplex('10 angle 30 + 5 angle 60'); has(r, '11.16'); has(r, '9.33'); });
  it('modulus and arg', () => has(solveComplex('z = 3 - 4i find |z| and arg z'), '|z| = 5'));
  it('hex prefix', () => has(solveDigital('convert 0x101 to binary'), '100000001'));
  it('binary fractions', () => has(solveDigital('101.11 + 10 binary'), '111.11'));
  it('binary subtraction', () => has(solveDigital('1101 - 101 in binary'), '1000'));
  it('invalid binary digit', () => expect(solveDigital('101 + 12 in binary')).toBeNull());
  it('plain decimal sum', () => expect(solveDigital('what is 100 - 1')).toBeNull());
  it('inverting amp', () => has(solveEngineering('inverting amp with Rf = 47k and Rin = 10k'), '-4.7'));
  it('damping words', () => has(solveEngineering('damping ratio 0.5 natural frequency 10 rad/s, find overshoot'), '16.3'));
  it('routh in a sentence', () => has(solveEngineering('is s^4+2s^3+3s^2+4s+5 stable'), 'Unstable'));
  it('routh with unknown K', () => expect(solveEngineering('is s^2 + 3s + K stable')).toBeNull());
  it('trig power', async () => has(await solveCalculus('differentiate sin^2(3x+1)'), 'cos('));
  it('goes to', async () => has(await solveCalculus('limit of (x^2-1)/(x-1) as x goes to 1'), '2'));
  it('area', async () => has(await solveCalculus('area under y = x^2 from 0 to 3'), '9'));
  it('area below the axis is declined', async () => expect(await solveCalculus('area under y = x^3 from -1 to 1')).toBeNull());
});