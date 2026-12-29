// Turns a Studio's on-screen SVG into a print-ready PNG for the Lab Report:
// cropped to the drawing, white background, colours darkened so pale-on-dark lines read on paper.

const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'letter-spacing'];
const DROP = ['.cs-wire-hit', '.cs-term-hit', '.cs-snap', '.cs-wire.preview', '.graph-hover-cursor', '.recharts-tooltip-wrapper', '.recharts-active-dot', '.recharts-tooltip-cursor'];

function rgba(c: string): [number, number, number, number] | null {
  const m = /^rgba?\(\s*(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)(?:[ ,/]+(\d*\.?\d+%?))?\s*\)$/.exec(c.trim());
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  return [Number(m[1]), Number(m[2]), Number(m[3]), a];
}
function hsl([r, g, b]: number[]): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

/** Maps a colour chosen for a dark screen to one that reads on white paper. */
export function forPaper(color: string, role: 'text' | 'shape'): string {
  const c = rgba(color);
  if (!c || c[3] === 0) return color;
  const [h, s, l] = hsl(c), a = c[3];
  const out = (hh: number, ss: number, ll: number) => `hsla(${hh.toFixed(0)}, ${(ss * 100).toFixed(0)}%, ${(ll * 100).toFixed(0)}%, ${a})`;
  if (s < 0.22) return l > 0.55 ? out(0, 0, 0.12) : l < 0.3 ? (role === 'shape' ? out(0, 0, 0.9) : out(0, 0, 0.3)) : out(0, 0, 0.55);
  if (role === 'shape' && l < 0.3) return out(h, Math.min(s, 0.45), 0.93);
  return out(h, s, Math.min(l, 0.36));
}

export interface Snapshot { url: string; width: number; height: number }

export async function snapshotSvg(svg: SVGSVGElement, opts: { pad?: number; scale?: number; keep?: (el: Element) => boolean } = {}): Promise<Snapshot> {
  const pad = opts.pad ?? 18, scale = opts.scale ?? 2;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const orig = [svg, ...svg.querySelectorAll('*')], copy = [clone, ...clone.querySelectorAll('*')];
  orig.forEach((el, i) => {
    const target = copy[i] as SVGElement | undefined;
    if (!target) return;
    const cs = getComputedStyle(el);
    const isText = /^(text|tspan)$/i.test(el.tagName);
    for (const p of PROPS) {
      let v = cs.getPropertyValue(p);
      if (!v) continue;
      if (p === 'fill' || p === 'stroke') v = forPaper(v, p === 'fill' && isText ? 'text' : 'shape');
      target.style.setProperty(p, v);
    }
    if (isText) target.style.setProperty('font-family', 'Calibri, Arial, Helvetica, sans-serif');
  });

  // measure the drawing (without the editing furniture) on the live element
  const ctm = svg.getScreenCTM();
  if (!ctm) throw new Error('The drawing is not visible, so it cannot be captured.');
  const inv = ctm.inverse();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const dropped = (el: Element) => DROP.some((s) => el.matches(s) || el.closest(s)) || (el.tagName === 'rect' && (el.getAttribute('fill') ?? '').startsWith('url(#')) || el.closest('defs') !== null || (opts.keep ? !opts.keep(el) : false);
  orig.forEach((el, i) => {
    if (el === svg || dropped(el) || !/^(path|line|polyline|polygon|circle|ellipse|rect|text)$/i.test(el.tagName)) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.fill === 'none' || cs.fill === 'rgba(0, 0, 0, 0)') && (cs.stroke === 'none' || cs.stroke === 'rgba(0, 0, 0, 0)')) return;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    const p1 = new DOMPoint(r.left, r.top).matrixTransform(inv), p2 = new DOMPoint(r.right, r.bottom).matrixTransform(inv);
    x0 = Math.min(x0, p1.x, p2.x); y0 = Math.min(y0, p1.y, p2.y); x1 = Math.max(x1, p1.x, p2.x); y1 = Math.max(y1, p1.y, p2.y);
    void i;
  });
  if (!Number.isFinite(x0)) throw new Error('There is nothing to capture yet.');
  const vb = svg.viewBox.baseVal;
  const rect = { x: Math.max(vb.x, x0 - pad), y: Math.max(vb.y, y0 - pad), w: 0, h: 0 };
  rect.w = Math.min(vb.x + vb.width, x1 + pad) - rect.x; rect.h = Math.min(vb.y + vb.height, y1 + pad) - rect.y;

  clone.querySelectorAll(DROP.join(',')).forEach((e) => e.remove());
  clone.querySelectorAll('rect').forEach((e) => { if ((e.getAttribute('fill') ?? '').startsWith('url(#')) e.remove(); });
  clone.removeAttribute('class'); clone.removeAttribute('role'); clone.removeAttribute('aria-label');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('viewBox', `${rect.x} ${rect.y} ${rect.w} ${rect.h}`);
  clone.setAttribute('width', String(Math.round(rect.w * scale)));
  clone.setAttribute('height', String(Math.round(rect.h * scale)));
  clone.style.background = '#ffffff';
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  for (const [k, v] of Object.entries({ x: rect.x, y: rect.y, width: rect.w, height: rect.h, fill: '#ffffff' })) bg.setAttribute(k, String(v));
  clone.insertBefore(bg, clone.firstChild);

  const blobUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('The picture could not be rendered.')); img.src = blobUrl; });
    const cv = document.createElement('canvas');
    cv.width = Math.round(rect.w * scale); cv.height = Math.round(rect.h * scale);
    const ctx = cv.getContext('2d');
    if (!ctx) throw new Error('No canvas available.');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return { url: cv.toDataURL('image/png'), width: cv.width, height: cv.height };
  } finally { URL.revokeObjectURL(blobUrl); }
}
