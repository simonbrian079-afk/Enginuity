import { describe, expect, it } from 'vitest';
import { solveEngineering } from './engSolve';
import { solveEM } from './emSolve';

const has = (r: { answer: string } | null, text: string) => expect(r?.answer ?? 'DECLINED').toContain(text);

describe('transformer, solenoid, point charge', () => {
  it('turns on each side', () => has(solveEngineering('transformer with 500 turns on the primary and 100 on the secondary, 230 V input, find the output voltage'), 'V2 = 46 V'));
  it('side named first', () => has(solveEngineering('transformer primary has 500 turns, secondary has 100 turns, input of 230 V'), 'V2 = 46 V'));
  it('unclear word order is declined', () => expect(solveEngineering('transformer primary 500 turns secondary 100 turns 230 V input')).toBeNull());
  it('turns per metre', () => has(solveEM('magnetic field in a solenoid with 2000 turns per metre carrying 3 A'), '7.54 mT'));
  it('turns per cm', () => has(solveEM('flux density in a solenoid with 10 turns per cm carrying 2 A'), '2.513 mT'));
  it('iron core is declined', () => expect(solveEM('magnetic field in an iron cored solenoid with 2000 turns per metre carrying 3 A')).toBeNull());
  it('point charge', () => has(solveEM('find the electric field 20 cm from a 5 nC charge'), '1.123 kV/m'));
  it('two charges are declined', () => expect(solveEM('electric field 20 cm from a 5 nC charge and a 3 nC charge')).toBeNull());
});