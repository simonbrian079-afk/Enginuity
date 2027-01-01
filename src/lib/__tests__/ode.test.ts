import { describe, it, expect } from 'vitest';
import { solveODE as s } from '../odeSolve';
import { solveLinearAlgebra as m } from '../linalgSolve';

describe('differential equations', () => {
  it('two real roots', () => expect(s("Solve y'' + 5y' + 6y = 0, y(0)=1, y'(0)=0")!.answer).toBe('y(x) = 3e^-2x - 2e^-3x'));
  it('repeated root', () => expect(s("y'' + 4y' + 4y = 0, y(0)=1, y'(0)=1")!.answer).toBe('y(x) = (1 + 3x)e^-2x'));
  it('complex roots', () => expect(s("y'' + 4y = 0, y(0)=2, y'(0)=0")!.answer).toBe('y(x) = 2cos(2x)'));
  it('constant forcing, time variable', () => expect(s('Solve dy/dt + 2y = 6, y(0) = 0')!.answer).toBe('y(t) = -3e^-2t + 3'));
  it('general solution', () => expect(s("y'' - y = 0")!.answer).toBe('y(x) = C_1e^x + C_2e^-x'));
  it('stays quiet when it cannot read all of it', () => {
    for (const q of ["y'' + y = sin x", "y' + 2y = x^2", "x y' + y = 0", "y' + y = 0, y(1) = 2", "y'' + y = 0, y(0)=1", "y' + y^2 = 0", "sin(x) + y' + y = 0"]) expect(s(q), q).toBeNull();
  });
});
describe('eigenvectors', () => {
  it('2x2', () => expect(m('Find the eigenvalues and eigenvectors of [2 1; 1 2]')!.answer).toContain('λ=3: v = [1, 1]'));
  it('repeated eigenvalue', () => expect(m('eigenvectors of [2 0; 0 2]')!.answer).toContain('v = [1, 0], v = [0, 1]'));
  it('leaves irrational ones alone', () => expect(m('eigenvectors of [1 1; 1 0]')).toBeNull());
});
