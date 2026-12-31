import { describe, it, expect } from 'vitest';
import { solveEngineering } from '../engSolve';

const text = (q: string) => JSON.stringify(solveEngineering(q));

describe('closed-loop transfer functions', () => {
  it('unity feedback with factored denominator', () => {
    expect(text('Find the closed-loop transfer function for unity feedback with G(s) = 10/(s(s+2))')).toContain('T(s) = 10 / (s^2 + 2s + 10)');
  });
  it('non-unity feedback', () => {
    expect(text('G(s) = 4/(s+1) and H(s) = 2/(s+3). Find the closed loop transfer function.')).toContain('T(s) = (4s + 12) / (s^2 + 4s + 11)');
  });
  it('positive feedback', () => {
    expect(text('Unity positive feedback, G(s) = 2/(s+5). Find the closed-loop transfer function')).toContain('T(s) = 2 / (s + 3)');
  });
  it('stays quiet when H is missing', () => {
    expect(solveEngineering('Find the closed-loop transfer function if G(s) = 1/(s+2)')).toBeNull();
  });
});

describe('closed-loop routing', () => {
  it('is not claimed by an earlier engine', async () => {
    const { solveDigital } = await import('../digitalSolve');
    expect(solveDigital('Find the closed-loop transfer function for unity feedback with G(s) = 10/(s(s+2))')).toBeNull();
  });
});
