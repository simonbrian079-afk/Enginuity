import { describe, it, expect } from 'vitest';
import { solveLinearAlgebra as s } from '../linalgSolve';
import { chunkQuestions } from '../textChunks';
import { answerText } from '../exportAnswer';
import { solveEngineering } from '../engSolve';

describe('matrices', () => {
  it('3x3 determinant', () => expect(s('Find the determinant of [[2,1,1],[1,3,2],[1,0,0]]')!.answer).toBe('det(A) = -1'));
  it('exact inverse', () => expect(s('Find the inverse of [4 7; 2 6]')!.answer).toBe('A^-1 = [3/5 -7/10; -1/5 2/5]'));
  it('decimals stay exact', () => expect(s('determinant of [0.1 0.2; 0.3 0.4]')!.answer).toBe('det(A) = -1/50'));
  it('singular', () => expect(s('inverse of [1 2; 2 4]')!.answer).toBe('No inverse (det = 0)'));
  it('eigenvalues', () => {
    const a = s('Find the eigenvalues of [2 1; 1 2]')!.answer;
    expect(a).toContain('3'); expect(a).toContain('1');
  });
});
describe('long files and export', () => {
  it('loses no question', () => {
    const t = Array.from({ length: 80 }, (_, i) => `${i + 1}. ${'Calculate the current. '.repeat(8)}`).join('\n');
    const c = chunkQuestions(t);
    expect(c.length).toBeGreaterThan(1);
    expect(c.every((x) => x.length <= 5000 && /^\d+\./.test(x))).toBe(true);
    expect(c.join('\n').match(/^\d+\./gm)!.length).toBe(80);
  });
  it('copies clean text with the poles', () => {
    const q = 'Find the poles and stability of G(s) = 10 / (s^2 + 3s + 2)';
    const out = answerText(q, solveEngineering(q)!);
    expect(out).not.toMatch(/\$|\\|\{/);
    expect(solveEngineering(q)!.steps.slice(-1)[0]).toMatch(/boxed.*-2.*-1/);
  });
});
