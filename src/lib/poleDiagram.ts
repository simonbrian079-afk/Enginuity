// s-plane sketch: poles as crosses, zeros as circles, unstable half shaded.
import type { SolveDiagram } from './supabase';

type Root = [number, number];
const n = (x: number) => String(Number(x.toPrecision(4)));

export function poleDiagram(poles: Root[], zeros: Root[] = []): SolveDiagram {
  const all = [...poles, ...zeros];
  const reach = 1.3 * Math.max(1, ...all.map(([a, b]) => Math.max(Math.abs(a), Math.abs(b))));
  const X = (re: number) => 180 + (re / reach) * 160, Y = (im: number) => 140 - (im / reach) * 120;
  const mark = ([re, im]: Root, pole: boolean) => {
    const x = X(re), y = Y(im);
    const shape = pole ? `<path d="M${x - 6} ${y - 6}l12 12M${x + 6} ${y - 6}l-12 12" stroke="currentColor" stroke-width="2.5"/>`
      : `<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="currentColor" stroke-width="2"/>`;
    const label = Math.abs(im) < 1e-7 ? n(re) : `${n(re)} ${im < 0 ? '−' : '+'} j${n(Math.abs(im))}`;
    return `${shape}<text x="${x}" y="${im < -1e-7 ? y + 22 : y - 12}" text-anchor="middle" font-size="12" fill="currentColor">${label}</text>`;
  };
  const svg = `<svg viewBox="0 0 360 280" width="100%" style="max-width:420px;display:block;margin:auto" xmlns="http://www.w3.org/2000/svg" font-family="sans-serif">`
    + `<rect x="180" y="20" width="160" height="240" fill="#ef4444" opacity="0.08"/>`
    + `<path d="M20 140H340M180 20V260" stroke="currentColor" opacity="0.45"/>`
    + `<text x="340" y="156" text-anchor="end" font-size="12" fill="currentColor">Real</text><text x="186" y="30" font-size="12" fill="currentColor">Imaginary</text>`
    + `<text x="336" y="252" text-anchor="end" font-size="11" fill="currentColor" opacity="0.6">unstable side</text>`
    + zeros.map((z) => mark(z, false)).join('') + poles.map((p) => mark(p, true)).join('') + `</svg>`;
  return { title: 'Pole plot (s-plane)', svg };
}
