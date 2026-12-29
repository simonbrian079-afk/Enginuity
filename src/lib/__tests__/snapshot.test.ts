import { describe, expect, it } from 'vitest';
import { forPaper } from '../snapshot';

const lightness = (hsl: string) => Number(/hsla?\(\s*\d+,\s*\d+%,\s*(\d+)%/.exec(hsl)![1]);
describe('colours for paper', () => {
  it('turns pale text and lines into dark ink', () => expect(lightness(forPaper('rgb(240, 240, 240)', 'text'))).toBeLessThan(20));
  it('turns dark gridlines and badge backgrounds into pale tints', () => expect(lightness(forPaper('rgb(30, 30, 34)', 'shape'))).toBeGreaterThan(85));
  it('keeps gold recognisably gold but darker', () => {
    const out = forPaper('rgb(233, 196, 110)', 'shape');
    expect(Number(/hsla?\((\d+)/.exec(out)![1])).toBeGreaterThan(30);
    expect(Number(/hsla?\((\d+)/.exec(out)![1])).toBeLessThan(50);
    expect(lightness(out)).toBeLessThan(40);
  });
  it('keeps two series distinguishable', () => expect(forPaper('rgb(233, 196, 110)', 'shape')).not.toBe(forPaper('rgb(143, 166, 196)', 'shape')));
  it('leaves transparent and unknown values alone', () => { expect(forPaper('rgba(0, 0, 0, 0)', 'shape')).toBe('rgba(0, 0, 0, 0)'); expect(forPaper('none', 'shape')).toBe('none'); });
});
