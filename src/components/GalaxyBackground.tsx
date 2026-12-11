import { useEffect, useRef } from 'react';
import { useTheme } from '../lib/theme';

// A quiet field of fine stars on a clean neutral sky.
//
// Calm on purpose: stars are tiny and evenly spread (no clumps, no empty patches), in three depth layers.
// They move on a slow current (each layer sways on its own wave, deeper layers a little more), shimmer
// only slightly, and once in a while a thin gold comet crosses the sky. Most stars are white; a few are gold.
// One canvas fills its parent, or the whole window with `fixed`. It paints its own background.
//
// Usage: as the FIRST child of a `relative` container, with the content in `relative z-10`.
// For every screen at once, mount `<GalaxyBackground fixed />` once in the app shell, behind the layout.

// --- engine (no React in here) ---

// Evenly spread points with a minimum distance between any two (Bridson's method), measured around the edges
// too, so the pattern is still even when it drifts off one side and comes back on the other.
export function spreadPoints(w: number, h: number, d: number, k = 24): [number, number][] {
  const cell = d / Math.SQRT2;
  const gw = Math.max(1, Math.floor(w / cell));
  const gh = Math.max(1, Math.floor(h / cell));
  const cw = w / gw, ch = h / gh;
  const grid = new Int32Array(gw * gh).fill(-1);
  const pts: [number, number][] = [];
  const active: number[] = [];
  const near = (a: number, b: number, size: number) => { const x = Math.abs(a - b); return Math.min(x, size - x); };

  const add = (x: number, y: number) => {
    pts.push([x, y]);
    grid[Math.floor(y / ch) * gw + Math.floor(x / cw)] = pts.length - 1;
    active.push(pts.length - 1);
  };
  add(Math.random() * w, Math.random() * h);

  while (active.length) {
    const ai = Math.floor(Math.random() * active.length);
    const [px, py] = pts[active[ai]];
    let placed = false;
    for (let n = 0; n < k && !placed; n++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = d * (1 + Math.random());
      const x = (((px + Math.cos(ang) * rad) % w) + w) % w;
      const y = (((py + Math.sin(ang) * rad) % h) + h) % h;
      const gx = Math.floor(x / cw), gy = Math.floor(y / ch);
      let free = true;
      for (let dj = -2; dj <= 2 && free; dj++) {
        for (let di = -2; di <= 2; di++) {
          const idx = grid[((gy + dj + gh) % gh) * gw + ((gx + di + gw) % gw)];
          if (idx < 0) continue;
          const dx = near(pts[idx][0], x, w), dy = near(pts[idx][1], y, h);
          if (dx * dx + dy * dy < d * d) { free = false; break; }
        }
      }
      if (free) { add(x, y); placed = true; }
    }
    if (!placed) active.splice(ai, 1);
  }
  return pts;
}

interface Star { x: number; y: number; size: number; alpha: number; tone: number; phase: number; rate: number }
interface Layer { stars: Star[]; vx: number; vy: number; flow: number; halo: boolean }
interface Comet { x: number; y: number; vx: number; vy: number; age: number; life: number }

export function makeGalaxy(ctx: CanvasRenderingContext2D, w: number, h: number, dark: boolean) {
  // [stars per pixel of area (roughly), size range, brightness, drift in pixels per second, sway in pixels]
  const specs = [
    { per: 1 / 7800, size: [0.65, 0.95], alpha: 0.4, vx: 1.6, vy: 0.6, flow: 5, halo: false },
    { per: 1 / 22000, size: [1.0, 1.4], alpha: 0.62, vx: 3.2, vy: 1.2, flow: 10, halo: false },
    { per: 1 / 80000, size: [1.4, 1.9], alpha: 0.88, vx: 6, vy: 2.2, flow: 18, halo: true },
  ];
  const layers: Layer[] = specs.map((s) => {
    const d = Math.sqrt(1 / (s.per * 1.42)); // minimum distance that gives about this many stars
    const stars = spreadPoints(w, h, d).map(([x, y]): Star => ({
      x, y,
      size: s.size[0] + Math.random() * (s.size[1] - s.size[0]),
      alpha: s.alpha * (0.8 + Math.random() * 0.2),
      tone: Math.random(),
      phase: Math.random() * Math.PI * 2,
      rate: 0.35 + Math.random() * 0.9,
    }));
    return { stars, vx: s.vx, vy: s.vy, flow: s.flow, halo: s.halo };
  });

  // the sky is built once, not on every frame: clean neutral black, no warm tint
  const cx = w * 0.5;
  const sky = ctx.createRadialGradient(cx, h * 0.38, 0, cx, h * 0.38, Math.max(w, h) * 0.9);
  if (dark) {
    sky.addColorStop(0, '#0e0e10');
    sky.addColorStop(0.55, '#09090a');
    sky.addColorStop(1, '#050506');
  } else {
    sky.addColorStop(0, '#fbfbfa');
    sky.addColorStop(1, '#f1f1f3');
  }

  let time = 0;
  let comet: Comet | null = null;
  let nextComet = 22 + Math.random() * 12; // the first one a few seconds after the page opens
  const wrap = (v: number, size: number) => ((v % size) + size) % size;

  function draw() {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    if (dark) ctx.globalCompositeOperation = 'lighter'; // light adds up, like real stars

    for (const layer of layers) {
      const ox = layer.vx * time, oy = layer.vy * time;
      for (const s of layer.stars) {
        // a slow current: each star sways on a wave that depends on where it is
        const fx = layer.flow * Math.sin(time * 0.13 + s.y * 0.005);
        const fy = layer.flow * Math.cos(time * 0.1 + s.x * 0.005);
        const x = wrap(s.x + ox + fx, w), y = wrap(s.y + oy + fy, h);
        const tw = 0.82 + 0.18 * Math.sin(time * s.rate + s.phase); // a gentle shimmer, never a blink
        const a = s.alpha * tw * (dark ? 1 : 0.72);
        // mostly white, a few gold; on a light page every star is a darker gold
        const rgb = dark
          ? s.tone < 0.82 ? '244,243,238' : '236,201,111'
          : s.tone < 0.7 ? '176,128,40' : '150,104,28';
        if (layer.halo) {
          ctx.fillStyle = `rgba(${rgb},${(a * 0.14).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, s.size * 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${rgb},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (dark && comet) {
      const k = Math.sin(Math.PI * Math.min(1, comet.age / comet.life)); // fades in and out
      const speed = Math.hypot(comet.vx, comet.vy);
      const tx = comet.x - (comet.vx / speed) * 140;
      const ty = comet.y - (comet.vy / speed) * 140;
      const g = ctx.createLinearGradient(tx, ty, comet.x, comet.y);
      g.addColorStop(0, 'rgba(236,201,111,0)');
      g.addColorStop(1, `rgba(251,234,180,${(0.85 * k).toFixed(3)})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(comet.x, comet.y);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,244,214,${(0.9 * k).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(comet.x, comet.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function step(seconds: number) {
    time += seconds;
    if (!dark) return;
    if (comet) {
      if (!(comet as any).announced) {
        (comet as any).announced = true;
        window.dispatchEvent(new CustomEvent('enginuity-comet', { detail: { y0: comet.y, y1: comet.y + comet.vy * comet.life, life: comet.life } }));
      }
      comet.age += seconds;
      comet.x += comet.vx * seconds;
      comet.y += comet.vy * seconds;
      if (comet.age > comet.life) {
        comet = null;
        nextComet = time + 14 + Math.random() * 16;
      }
    } else if (time > nextComet) {
      const ang = ((18 + Math.random() * 14) * Math.PI) / 180;
      comet = {
        x: w * (0.1 + Math.random() * 0.5),
        y: h * (0.04 + Math.random() * 0.3),
        vx: Math.cos(ang) * 620,
        vy: Math.sin(ang) * 620,
        age: 0,
        life: 1 + Math.random() * 0.4,
      };
    }
  }

  return { draw, step, count: layers.reduce((n, l) => n + l.stars.length, 0) };
}
// --- end engine ---

export default function GalaxyBackground({ fixed = false }: { fixed?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  const dark = theme === 'dark';

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let galaxy: ReturnType<typeof makeGalaxy> | null = null;
    let raf = 0;
    let last = performance.now();
    const FRAME_MS = 33; // the drift is slow, so about 30 frames a second looks identical and costs half

    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1); // stars this small need no more detail
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      galaxy = makeGalaxy(ctx, w, h, dark);
      galaxy.step(20); // start part-way through the drift, so it never looks freshly placed
      galaxy.draw();
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || !galaxy) {
        last = now;
        return;
      }
      if (now - last < FRAME_MS) return;
      galaxy.step(Math.min(0.1, (now - last) / 1000));
      last = now;
      galaxy.draw();
    };

    resize();
    const watcher = new ResizeObserver(resize);
    watcher.observe(fixed ? document.documentElement : canvas.parentElement ?? canvas);
    if (!still) raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      watcher.disconnect();
    };
  }, [dark, fixed]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={`${fixed ? 'fixed' : 'absolute'} inset-0 w-full h-full pointer-events-none`}
      style={{ zIndex: 0 }}
    />
  );
}