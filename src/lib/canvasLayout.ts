// Layout for the Circuit Studio canvas: wire routing and label placement that keep clear of symbols.
// Everything is in SVG pixels. This is drawing only: connectivity and solving live in labSolver.

import { pinsOf, terminalPos, type Part } from './labSolver';

export type Pt = [number, number];
export interface Box { x: number; y: number; w: number; h: number }
export interface Placed { x: number; y: number; anchor: 'start' | 'middle' | 'end'; box: Box }

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export function partBox(p: Part, grid: number): Box {
  const cx = p.x * grid, cy = p.y * grid;
  if (p.kind === 'GND') return { x: cx - 14, y: cy, w: 28, h: 23 };
  const thick = p.kind === 'V' || p.kind === 'I' ? 36 : p.kind === 'C' ? 30 : 22;
  return p.rot % 2 === 0
    ? { x: cx - 40, y: cy - thick / 2, w: 80, h: thick }
    : { x: cx - thick / 2, y: cy - 40, w: thick, h: 80 };
}

// a wire segment as a thin box, so one overlap test serves wires, parts and labels
const segBox = (a: Pt, b: Pt): Box => ({
  x: Math.min(a[0], b[0]) - 1, y: Math.min(a[1], b[1]) - 1,
  w: Math.abs(a[0] - b[0]) + 2, h: Math.abs(a[1] - b[1]) + 2,
});

/** Right-angled route from a to b that crosses as few symbols as possible, then has few bends and short length. */
export function routeWire(a: Pt, b: Pt, parts: Part[], grid: number, others: Pt[][] = []): Pt[] {
  // shrink the bodies so that touching a terminal does not count as crossing the part
  const bodies = parts.map((p) => {
    const q = partBox(p, grid);
    return { x: q.x + 3, y: q.y + 3, w: q.w - 6, h: q.h - 6 };
  });
  const pins = parts.flatMap((p) => pinsOf(p).map((pin) => {
    const [x, y] = terminalPos(p, pin);
    return [x * grid, y * grid] as Pt;
  }));
  const otherSegs = others.flatMap((w) => routeBoxes(w));
  const [ax, ay] = a, [bx, by] = b;
  const mx = Math.round((ax + bx) / 2 / grid) * grid;
  const my = Math.round((ay + by) / 2 / grid) * grid;
  const candidates: Pt[][] = [[a, [bx, ay], b], [a, [ax, by], b]];
  for (const d of [0, -2, 2, -4, 4, -6, 6]) {
    const x = mx + d * grid, y = my + d * grid;
    candidates.push([a, [x, ay], [x, by], b], [a, [ax, y], [bx, y], b]);
  }

  let best: Pt[] = [a, b], bestScore = Infinity;
  for (const raw of candidates) {
    // drop repeated points and points in the middle of a straight run
    const pts = raw.filter((p, i) => i === 0 || p[0] !== raw[i - 1][0] || p[1] !== raw[i - 1][1]);
    for (let i = pts.length - 2; i > 0; i--) {
      const [p, q, r] = [pts[i - 1], pts[i], pts[i + 1]];
      const straight = (p[0] === q[0] && q[0] === r[0] && (q[1] - p[1]) * (r[1] - q[1]) > 0) ||
        (p[1] === q[1] && q[1] === r[1] && (q[0] - p[0]) * (r[0] - q[0]) > 0);
      if (straight) pts.splice(i, 1);
    }
    let score = (pts.length - 2) * 25;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], s = segBox(p, q);
      score += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
      for (const body of bodies) if (overlap(s, body) > 0) score += 5000;
      // sharing a stretch with another wire makes two nets look like one; crossing at right angles is fine
      for (const o of otherSegs) if (overlap(s, o) > 24) score += 1500;
      // running over someone else's terminal looks like a connection that is not there
      for (const [x, y] of pins) {
        if ((x === ax && y === ay) || (x === bx && y === by)) continue;
        if (overlap(s, { x: x - 2, y: y - 2, w: 4, h: 4 }) > 0) score += 800;
      }
    }
    if (score < bestScore) { bestScore = score; best = pts; }
  }
  return best;
}

export const routeBoxes = (pts: Pt[]): Box[] => pts.slice(1).map((p, i) => segBox(pts[i], p));

function pick(options: Placed[], solid: Box[], lines: Box[], width: number, height: number): Placed {
  let best = options[0], bestScore = Infinity;
  options.forEach((o, order) => {
    const b = o.box;
    let score = order; // earlier options are preferred when equally clear
    for (const s of solid) score += overlap(b, s) * 10;
    for (const l of lines) score += overlap(b, l) * 3;
    score += (b.w * b.h - overlap(b, { x: 0, y: 0, w: width, h: height })) * 20;
    if (score < bestScore) { bestScore = score; best = o; }
  });
  return best;
}

const CHAR = 7; // width of one monospace character at the canvas font size
const at = (x: number, y: number, anchor: Placed['anchor'], w: number, h: number): Placed => ({
  x, y, anchor,
  box: { x: anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2, y, w, h },
});

export interface LabelInput { id: string; name: string; value: string }
export interface BadgeInput { x: number; y: number; text: string }

/** Places every part label, then every voltage badge, each clear of what is already on the canvas. */
export function layoutCanvas(
  parts: Part[], labels: LabelInput[], badges: BadgeInput[], routes: Pt[][],
  grid: number, width: number, height: number,
): { labels: Map<string, Placed>; badges: Placed[] } {
  const solid = parts.map((p) => partBox(p, grid));
  const lines = routes.flatMap(routeBoxes);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const out = new Map<string, Placed>();

  for (const label of labels) {
    const p = byId.get(label.id);
    if (!p) continue;
    const body = partBox(p, grid);
    const w = Math.max(label.name.length, label.value.length) * CHAR + 2, h = 27;
    const cx = body.x + body.w / 2, cy = body.y + body.h / 2;
    const above = at(cx, body.y - h - 2, 'middle', w, h);
    const below = at(cx, body.y + body.h + 2, 'middle', w, h);
    const right = at(body.x + body.w + 5, cy - h / 2, 'start', w, h);
    const left = at(body.x - 5, cy - h / 2, 'end', w, h);
    const order = p.rot % 2 === 0 ? [above, below, right, left] : [right, left, above, below];
    const placed = pick(order, solid, lines, width, height);
    out.set(label.id, placed);
    solid.push(placed.box);
  }

  const placedBadges = badges.map((b) => {
    const w = b.text.length * CHAR + 12, h = 20;
    const options: Placed[] = [];
    for (const d of [8, 26, 46]) {
      options.push(
        at(b.x + d, b.y - h - d, 'start', w, h), at(b.x - d, b.y - h - d, 'end', w, h),
        at(b.x + d, b.y + d, 'start', w, h), at(b.x - d, b.y + d, 'end', w, h),
      );
    }
    const placed = pick(options, solid, lines, width, height);
    solid.push(placed.box);
    return placed;
  });

  return { labels: out, badges: placedBadges };
}
