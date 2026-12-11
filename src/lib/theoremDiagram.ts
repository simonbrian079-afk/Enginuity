// theoremDiagram.ts — clean SVG circuit diagrams drawn from the same data the solver uses.
// Nothing here comes from the AI: positions, symbols and values are all computed.
// Colours use currentColor, so a diagram follows the page's text colour (light or dark).

import { eng, type Port } from './Theorems';

const GND = '0';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f = (n: number) => Number(n.toFixed(2));

const wire = (x1: number, y1: number, x2: number, y2: number, dash = false) =>
  `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="currentColor" stroke-width="2" stroke-linecap="round"${dash ? ' stroke-dasharray="5 4"' : ''}/>`;
const dot = (x: number, y: number) => `<circle cx="${f(x)}" cy="${f(y)}" r="3.5" fill="currentColor"/>`;
const terminal = (x: number, y: number) =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="5" fill="none" stroke="currentColor" stroke-width="2"/>`;
const txt = (x: number, y: number, s: string, o: { anchor?: string; size?: number; weight?: number; op?: number } = {}) =>
  `<text x="${f(x)}" y="${f(y)}" text-anchor="${o.anchor ?? 'middle'}" font-size="${o.size ?? 13}" font-weight="${o.weight ?? 400}" fill="currentColor" fill-opacity="${o.op ?? 1}">${esc(s)}</text>`;

function resistor(cx: number, cy: number, vertical: boolean, dash = false): string {
  const pts = [[-25, 0], [-20, 0], [-15, -9], [-5, 9], [5, -9], [15, 9], [20, 0], [25, 0]];
  const p = pts.map(([a, b]) => (vertical ? `${f(cx + b)},${f(cy + a)}` : `${f(cx + a)},${f(cy + b)}`)).join(' ');
  return `<polyline points="${p}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${dash ? ' stroke-dasharray="5 4"' : ''}/>`;
}
// An inductor: four humps. 50 px long, like the resistor.
function inductor(cx: number, cy: number, vertical: boolean): string {
  const d = `M${f(cx - 25)},${f(cy)} h1 a6,6 0 0 1 12,0 a6,6 0 0 1 12,0 a6,6 0 0 1 12,0 a6,6 0 0 1 12,0 h1`;
  return `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"${vertical ? ` transform="rotate(90 ${f(cx)} ${f(cy)})"` : ''}/>`;
}
// A capacitor: two plates. 50 px long, like the resistor.
function capacitor(cx: number, cy: number, vertical: boolean): string {
  const g = wire(cx - 25, cy, cx - 4, cy) + wire(cx + 4, cy, cx + 25, cy) + wire(cx - 4, cy - 13, cx - 4, cy + 13) + wire(cx + 4, cy - 13, cx + 4, cy + 13);
  return vertical ? `<g transform="rotate(90 ${f(cx)} ${f(cy)})">${g}</g>` : g;
}
// A voltage source standing upright (a shunt branch): + and − stacked
function vsource(cx: number, cy: number, plusTop: boolean): string {
  return (
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="17" fill="none" stroke="currentColor" stroke-width="2"/>` +
    txt(cx, cy - 4, plusTop ? '+' : '−', { size: 14, weight: 600 }) +
    txt(cx, cy + 13, plusTop ? '−' : '+', { size: 14, weight: 600 })
  );
}
// A voltage source lying along the top rail: + and − side by side
function vsourceH(cx: number, cy: number, plusLeft: boolean): string {
  return (
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="17" fill="none" stroke="currentColor" stroke-width="2"/>` +
    txt(cx - 7, cy + 5, plusLeft ? '+' : '−', { size: 14, weight: 600 }) +
    txt(cx + 7, cy + 5, plusLeft ? '−' : '+', { size: 14, weight: 600 })
  );
}
function isource(cx: number, cy: number, dir: 'up' | 'down' | 'left' | 'right'): string {
  const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  const tipX = cx + dx * 9, tipY = cy + dy * 9, tailX = cx - dx * 9, tailY = cy - dy * 9;
  const px = -dy, py = dx;
  const head = `${f(tipX)},${f(tipY)} ${f(tipX - dx * 7 + px * 4)},${f(tipY - dy * 7 + py * 4)} ${f(tipX - dx * 7 - px * 4)},${f(tipY - dy * 7 - py * 4)}`;
  return (
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="17" fill="none" stroke="currentColor" stroke-width="2"/>` +
    wire(tailX, tailY, tipX - dx * 3, tipY - dy * 3) +
    `<polygon points="${head}" fill="currentColor"/>`
  );
}
const ground = (x: number, y: number) =>
  wire(x, y, x, y + 8) + wire(x - 12, y + 8, x + 12, y + 8) + wire(x - 8, y + 13, x + 8, y + 13) + wire(x - 4, y + 18, x + 4, y + 18);

const wrap = (w: number, h: number, body: string, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${f(h)}" role="img" aria-label="${esc(label)}" ` +
  `style="width:100%;max-width:${f(w)}px;height:auto;color:inherit" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${body}</svg>`;

// Name above, value below, for a part drawn left-to-right
const labelH = (cx: number, y: number, name: string, value: string) =>
  txt(cx, y - 24, name, { weight: 600 }) + txt(cx, y + 34, value, { size: 12, op: 0.8 });
// Name and value to the right of a part drawn top-to-bottom
const labelV = (x: number, cy: number, name: string, value: string) =>
  txt(x + 24, cy - 1, name, { anchor: 'start', weight: 600 }) + txt(x + 24, cy + 14, value, { anchor: 'start', size: 12, op: 0.8 });

// What the ladder diagram can draw. `label` replaces the usual value text (used for AC sources, e.g. "10 V ∠ 30°").
export interface DrawElement { type: 'R' | 'V' | 'I' | 'L' | 'C'; id: string; a: string; b: string; value: number; label?: string }
const unitOf = (e: DrawElement) => ({ R: 'Ω', L: 'H', C: 'F', V: 'V', I: 'A' }[e.type]);
const valueText = (e: DrawElement) => e.label ?? eng(e.value, unitOf(e));
const isPassive = (e: DrawElement) => e.type === 'R' || e.type === 'L' || e.type === 'C';
// A rough width for a piece of text, so the picture is never cut off on the right
const textW = (s: string, size: number) => s.length * size * 0.6;

/* ------------------------------------------------------------------ */
/* Equivalent circuits                                                 */
/* ------------------------------------------------------------------ */

/** Thevenin equivalent: a voltage source in series with Rth. With `load`, a matched load is drawn across A and B. */
export function theveninSvg(Vth: number, Rth: number, load?: { name: string; value: number }): string {
  const T = 60, B = 190, M = 125, X0 = 80, XR = 270;
  let s = '';
  s += wire(X0, T, X0, M - 17) + vsource(X0, M, true) + wire(X0, M + 17, X0, B);
  s += wire(X0, T, 115, T) + resistor(140, T, false) + wire(165, T, load ? XR : XR - 5, T);
  s += wire(X0, B, load ? XR : XR - 5, B);
  s += txt(X0 - 28, M - 2, 'Vth', { anchor: 'end', weight: 600 }) + txt(X0 - 28, M + 13, eng(Vth, 'V'), { anchor: 'end', size: 12, op: 0.8 });
  s += labelH(140, T, 'Rth', eng(Rth, 'Ω'));
  if (load) {
    s += wire(XR, T, XR, M - 25) + resistor(XR, M, true) + wire(XR, M + 25, XR, B);
    s += labelV(XR, M, load.name, eng(load.value, 'Ω'));
    s += dot(XR, T) + dot(XR, B);
    s += txt(XR - 12, T - 8, 'A', { anchor: 'end', weight: 600 }) + txt(XR - 12, B + 18, 'B', { anchor: 'end', weight: 600 });
    return wrap(XR + 90, 225, s, 'Thevenin equivalent circuit with the matched load');
  }
  s += terminal(XR, T) + terminal(XR, B);
  s += txt(XR + 14, T + 4, 'A', { anchor: 'start', weight: 600 }) + txt(XR + 14, B + 4, 'B', { anchor: 'start', weight: 600 });
  return wrap(XR + 50, 225, s, 'Thevenin equivalent circuit');
}

/** Norton equivalent: a current source in parallel with RN. */
export function nortonSvg(IN: number, RN: number): string {
  const T = 60, B = 190, M = 125, X0 = 80, XR = 270, XN = 180;
  let s = '';
  s += wire(X0, T, X0, M - 17) + isource(X0, M, IN >= 0 ? 'up' : 'down') + wire(X0, M + 17, X0, B);
  s += wire(X0, T, XR - 5, T) + wire(X0, B, XR - 5, B);
  s += wire(XN, T, XN, M - 25) + resistor(XN, M, true) + wire(XN, M + 25, XN, B);
  s += dot(XN, T) + dot(XN, B);
  s += txt(X0 - 28, M - 2, 'IN', { anchor: 'end', weight: 600 }) + txt(X0 - 28, M + 13, eng(Math.abs(IN), 'A'), { anchor: 'end', size: 12, op: 0.8 });
  s += labelV(XN, M, 'RN', eng(RN, 'Ω'));
  s += terminal(XR, T) + terminal(XR, B);
  s += txt(XR + 14, T + 4, 'A', { anchor: 'start', weight: 600 }) + txt(XR + 14, B + 4, 'B', { anchor: 'start', weight: 600 });
  return wrap(XR + 50, 225, s, 'Norton equivalent circuit');
}

/* ------------------------------------------------------------------ */
/* The original circuit, drawn as a ladder                              */
/* ------------------------------------------------------------------ */
// Covers the common textbook shape: a top rail of series parts (resistors, current sources and
// voltage sources), with parts hanging down to a ground rail.
// Anything else (bridges, loops, floating sources) returns null and the page simply shows no diagram.

export function ladderSvg(els: DrawElement[], opts: { port?: Port; loadIds?: string[] } = {}): string | null {
  const loadIds = opts.loadIds ?? [];
  const series = els.filter(e => e.a !== GND && e.b !== GND);
  const shunts = els.filter(e => e.a === GND || e.b === GND);
  const railNodes = [...new Set(els.flatMap(e => [e.a, e.b]))].filter(n => n !== GND);
  if (!railNodes.length || railNodes.length > 8) return null;

  // the rail nodes must form one simple path
  const adj = new Map<string, DrawElement[]>(railNodes.map(n => [n, []]));
  const pairs = new Set<string>();
  for (const e of series) {
    const key = [e.a, e.b].sort().join('|');
    if (pairs.has(key) || e.a === e.b) return null;
    pairs.add(key);
    adj.get(e.a)!.push(e);
    adj.get(e.b)!.push(e);
  }
  if (series.length !== railNodes.length - 1) return null;
  if ([...adj.values()].some(l => l.length > 2)) return null;
  const ends = railNodes.filter(n => adj.get(n)!.length <= 1);
  if (!ends.length) return null;
  const hasV = (n: string) => shunts.some(e => e.type === 'V' && (e.a === n || e.b === n));
  const start = ends.find(hasV) ?? ends[0];
  const order: string[] = [start];
  const links: DrawElement[] = [];
  while (order.length < railNodes.length) {
    const cur = order[order.length - 1];
    const next = adj.get(cur)!.find(e => !links.includes(e));
    if (!next) return null;
    links.push(next);
    order.push(next.a === cur ? next.b : next.a);
  }
  if (order.length !== railNodes.length) return null;

  const RAIL = 70, GROUND = 220, MID = 145, BR = 100, GAP = 120;
  const groups = order.map(n => {
    const mine = shunts.filter(e => e.a === n || e.b === n);
    mine.sort((a, b) => (a.type === 'V' ? -1 : 0) - (b.type === 'V' ? -1 : 0));
    return mine;
  });
  const xl: number[] = [], xr: number[] = [];
  order.forEach((_, i) => {
    xl[i] = i === 0 ? 55 : xr[i - 1] + GAP;
    xr[i] = xl[i] + Math.max(0, groups[i].length - 1) * BR;
  });

  let s = '';
  let right = xr[order.length - 1] + 40; // furthest point to the right, so nothing is cut off
  const totalShunts = shunts.length;

  // The ground rail runs the full width. The top rail is drawn in pieces, only where the wire really is,
  // so it never runs through the middle of a resistor or a source.
  s += wire(xl[0], GROUND, xr[order.length - 1], GROUND);
  s += ground(xl[0], GROUND);
  order.forEach((_, i) => {
    if (xr[i] > xl[i]) s += wire(xl[i], RAIL, xr[i], RAIL);
  });

  // series parts between consecutive rail nodes
  links.forEach((e, i) => {
    const x1 = xr[i], x2 = xl[i + 1], mid = (x1 + x2) / 2;
    const dash = loadIds.includes(e.id);
    const half = isPassive(e) ? 25 : 17;
    s += wire(x1, RAIL, mid - half, RAIL, dash) + wire(mid + half, RAIL, x2, RAIL, dash);
    if (e.type === 'R') s += resistor(mid, RAIL, false, dash);
    else if (e.type === 'L') s += inductor(mid, RAIL, false);
    else if (e.type === 'C') s += capacitor(mid, RAIL, false);
    else if (e.type === 'V') s += vsourceH(mid, RAIL, e.a === order[i]); // + is on the a side
    else s += isource(mid, RAIL, e.a === order[i] ? 'right' : 'left');
    s += labelH(mid, RAIL, e.id, valueText(e));
  });

  // parts hanging down to ground
  order.forEach((n, i) => {
    groups[i].forEach((e, k) => {
      const x = xl[i] + k * BR;
      const dash = loadIds.includes(e.id);
      const half = isPassive(e) ? 25 : 17;
      s += wire(x, RAIL, x, MID - half, dash) + wire(x, MID + half, x, GROUND, dash);
      if (e.type === 'R') s += resistor(x, MID, true, dash);
      else if (e.type === 'L') s += inductor(x, MID, true);
      else if (e.type === 'C') s += capacitor(x, MID, true);
      else if (e.type === 'V') s += vsource(x, MID, e.a !== GND);
      else s += isource(x, MID, e.a !== GND ? 'down' : 'up');
      const value = valueText(e) + (dash ? ' (load)' : '');
      s += labelV(x, MID, e.id, value);
      right = Math.max(right, x + 24 + Math.max(textW(e.id, 13), textW(value, 12)) + 8);
      const degree = (adj.get(n)!.length) + groups[i].length;
      if (degree >= 3) s += dot(x, RAIL);
      if (totalShunts >= 2) s += dot(x, GROUND);
    });
  });

  // terminals A and B at the port node (the load, if drawn dashed, sits across them)
  const pi = opts.port && opts.port.n === GND ? order.indexOf(opts.port.p) : -1;
  if (pi >= 0) {
    const x = xr[pi];
    s += wire(x, RAIL, x, RAIL - 30) + terminal(x, RAIL - 35) + txt(x + 12, RAIL - 31, 'A', { anchor: 'start', weight: 600 });
    s += wire(x, GROUND, x, GROUND + 28) + terminal(x, GROUND + 33) + txt(x + 12, GROUND + 37, 'B', { anchor: 'start', weight: 600 });
    right = Math.max(right, x + 30);
  }

  return wrap(right + 10, GROUND + 60, s, 'Circuit diagram');
}

/* ------------------------------------------------------------------ */
/* Phasor diagram (AC)                                                 */
/* ------------------------------------------------------------------ */

/** Phasors drawn as arrows from the origin in the complex plane. One scale for the whole diagram, so use one unit per diagram. */
export function phasorSvg(items: { name: string; re: number; im: number; unit: string }[]): string | null {
  const shown = items.filter(p => Number.isFinite(p.re) && Number.isFinite(p.im) && Math.hypot(p.re, p.im) > 0).slice(0, 5);
  if (!shown.length) return null;
  const H = 280, CX = 170, CY = 140, R = 100;
  const biggest = Math.max(...shown.map(p => Math.hypot(p.re, p.im)));
  const k = R / biggest;
  const dashes = ['', '7 4', '2 4', '10 4 2 4', '4 4'];
  let s = '';
  let minX = CX - 135, maxX = CX + 135; // the picture grows sideways if a label needs the room
  // axes
  s += wire(CX - 135, CY, CX + 135, CY).replace('stroke-width="2"', 'stroke-width="1" stroke-opacity="0.35"');
  s += wire(CX, CY + 118, CX, CY - 118).replace('stroke-width="2"', 'stroke-width="1" stroke-opacity="0.35"');
  // The axis names move out of the way of a phasor that lies along that axis
  const nearReal = shown.some(p => p.re > 0 && Math.abs(p.im) / Math.hypot(p.re, p.im) < 0.35);
  const nearImag = shown.some(p => p.im > 0 && p.re >= 0 && Math.abs(p.re) / Math.hypot(p.re, p.im) < 0.35);
  s += nearReal ? txt(CX - 135, CY + 16, 'Re', { anchor: 'start', size: 11, op: 0.55 }) : txt(CX + 135, CY + 16, 'Re', { anchor: 'end', size: 11, op: 0.55 });
  s += nearImag ? txt(CX - 8, CY - 108, 'Im', { anchor: 'end', size: 11, op: 0.55 }) : txt(CX + 8, CY - 108, 'Im', { anchor: 'start', size: 11, op: 0.55 });
  shown.forEach((p, i) => {
    const mag = Math.hypot(p.re, p.im);
    const ang = Math.round((Math.atan2(p.im, p.re) * 180 / Math.PI) * 100) / 100 + 0;
    const x = CX + p.re * k, y = CY - p.im * k;
    const ux = (x - CX) / (mag * k), uy = (y - CY) / (mag * k);
    const bx = x - ux * 11, by = y - uy * 11; // where the arrow head starts
    const head = `${f(x)},${f(y)} ${f(bx - uy * 5)},${f(by + ux * 5)} ${f(bx + uy * 5)},${f(by - ux * 5)}`;
    s += wire(CX, CY, bx, by, false).replace('stroke-linecap="round"', `stroke-linecap="round"${dashes[i] ? ` stroke-dasharray="${dashes[i]}"` : ''}`);
    s += `<polygon points="${head}" fill="currentColor"/>`;
    const right = x >= CX;
    const value = `${eng(mag, p.unit)} ∠ ${ang}°`;
    const reach = 9 + Math.max(textW(p.name, 13) * 1.15, textW(value, 11));
    if (right) maxX = Math.max(maxX, x + reach); else minX = Math.min(minX, x - reach);
    s += txt(x + (right ? 9 : -9), y - 4, p.name, { anchor: right ? 'start' : 'end', weight: 600, size: 13 });
    s += txt(x + (right ? 9 : -9), y + 11, value, { anchor: right ? 'start' : 'end', size: 11, op: 0.8 });
  });
  s += dot(CX, CY);
  const pad = 8;
  return wrap(maxX - minX + 2 * pad, H, `<g transform="translate(${f(pad - minX)} 0)">${s}</g>`, 'Phasor diagram');
}