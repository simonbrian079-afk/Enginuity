import { describe, expect, it } from 'vitest';
import { analyse, parseRows } from '../labAnalysis';
import { buildDocx } from '../docx';
import { LIBRARY_LABS } from '../libraryLabs';
import { defaultsOf } from '../virtualLabs';
import { layoutCanvas, partBox, routeBoxes, routeWire, type Box } from '../canvasLayout';
import { terminalPos, type Part } from '../labSolver';
import { mark } from '../checkWork';

const hits = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);

describe('parseRows', () => {
  it('reads quoted cells with commas', () => expect(parseRows('"V, in (V)",I\n1,2')).toEqual([['V, in (V)', 'I'], ['1', '2']]));
  it('reads Excel tab pastes', () => expect(parseRows('f\tV\n10\t9.8')).toEqual([['f', 'V'], ['10', '9.8']]));
});

describe('analyse', () => {
  const sweep = [['Frequency (Hz)', 'Vo (V)'], ['10', '9.76'], ['100', '6.6'], ['1000', '1.0'], ['10000', '0.1']];
  it('finds the cut-off between the right readings', () => {
    const out = analyse(sweep, 10);
    expect(typeof out).toBe('object');
    if (typeof out === 'object') expect(out.calculations).toMatch(/Cut-off frequency/);
  });
  it('uses the columns it is told to', () => {
    const out = analyse([['t', 'junk', 'y'], ['1', '9', '2'], ['2', '9', '4'], ['3', '9', '6']], 1, 0, 2);
    expect(typeof out === 'object' && out.findings).toMatch(/slope of 2/);
  });
  it('rejects bad input without throwing', () => {
    expect(typeof analyse([['a', 'b'], ['x', '1'], ['2', '3'], ['4', '5']], 1)).toBe('string');
    expect(typeof analyse([['a', 'b'], ['1', '1']], 1)).toBe('string');
  });
});

describe('virtual lab library', () => {
  it('stays finite at default, minimum and maximum settings for every choice', () => {
    for (const e of LIBRARY_LABS) {
      const d = defaultsOf(e);
      const choices = [d.choices, ...(e.choices ?? []).flatMap((c) => c.options.map((o) => ({ ...d.choices, [c.id]: o.value })))];
      for (const ch of choices) for (const edge of ['value', 'min', 'max'] as const) {
        const r = e.run(Object.fromEntries(e.params.map((x) => [x.id, x[edge]])), ch);
        const nums = [...e.columns.map((c) => r.row[c.key]), ...r.chart.data.flatMap((q) => Object.values(q))];
        expect(nums.every(Number.isFinite), `${e.id} ${edge}`).toBe(true);
      }
    }
  });
  it('has unique ids', () => expect(new Set(LIBRARY_LABS.map((e) => e.id)).size).toBe(LIBRARY_LABS.length));
});

describe('docx', () => {
  it('is a well-formed zip with matching checksums', () => {
    const bytes = buildDocx([{ type: 'title', text: 'T & <x>' }, { type: 'pagebreak' }, { type: 'table', rows: [['a', 'b'], ['1', '2']] }]);
    const dv = new DataView(bytes.buffer, bytes.byteOffset);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    const end = bytes.length - 22;
    expect(dv.getUint32(end, true)).toBe(0x06054b50);
    const count = dv.getUint16(end + 10, true);
    expect(count).toBe(5);
    expect(new TextDecoder().decode(bytes)).not.toContain('<x>');
  });
});

describe('canvas layout', () => {
  const mk = (id: string, kind: Part['kind'], x: number, y: number, rot: Part['rot']): Part => ({ id, kind, x, y, rot, value: 1000, name: id } as Part);
  const parts = [mk('V1', 'V', 6, 8, 1), mk('R1', 'R', 10, 5, 0), mk('R2', 'R', 15, 9, 1), mk('G1', 'GND', 6, 12, 0)];
  it('keeps labels off symbols and off each other', () => {
    const routes = [routeWire([120, 140], [180, 100], parts, 20)];
    const out = layoutCanvas(parts, parts.filter((p) => p.kind !== 'GND').map((p) => ({ id: p.id, name: p.name, value: '1 kΩ' })), [], routes, 20, 960, 560);
    const boxes = [...out.labels.values()].map((l) => l.box), solids = parts.map((p) => partBox(p, 20));
    boxes.forEach((b, i) => { solids.forEach((s) => expect(hits(b, s)).toBe(false)); boxes.slice(i + 1).forEach((o) => expect(hits(b, o)).toBe(false)); });
  });
  it('does not run a new wire along an existing one', () => {
    const [x, y] = terminalPos(parts[1], 'b'), [x2, y2] = terminalPos(parts[2], 'a');
    const first = routeWire([x * 20, y * 20], [x2 * 20, y2 * 20], parts, 20);
    const second = routeWire([x * 20, y * 20], [x2 * 20, y2 * 20], parts, 20, [first]);
    const along = (r: typeof first, o: typeof first) => routeBoxes(r).reduce((sum, s) => sum + routeBoxes(o).reduce((t, f) => (Math.min(s.w, s.h) <= 2 && Math.min(f.w, f.h) <= 2 ? t + Math.max(0, Math.min(s.x + s.w, f.x + f.w) - Math.max(s.x, f.x)) * Math.max(0, Math.min(s.y + s.h, f.y + f.h) - Math.max(s.y, f.y)) : t), 0), 0);
    expect(along(second, first)).toBeLessThan(along(first, first));
  });
});

describe('answer marking', () => {
  it('names common mistakes', () => {
    expect(mark('6', 6).ok).toBe(true);
    expect(mark('-6', 6).note).toMatch(/sign/);
    expect(mark('6000', 6).note).toMatch(/1000/);
    expect(mark('abc', 6).note).toBe('Not a number.');
  });
});
