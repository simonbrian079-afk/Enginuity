// Turns a results table into calculations, plain findings and graph points. Every number comes from the table.
export interface Analysis { calculations: string; findings: string; points: [number, number][]; xLabel: string; yLabel: string; logX: boolean }

const f3 = (n: number) => String(Number(n.toPrecision(3)));

/** Splits pasted text into cells. Understands "quoted, cells" and tab-separated Excel pastes. */
export function parseRows(text: string): string[][] {
  return text.split('\n').filter((l) => l.trim()).map((line) => {
    if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
    const cells: string[] = [];
    let cell = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) { if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
      else if (ch === '"') quoted = true;
      else if (ch === ',') { cells.push(cell.trim()); cell = ''; }
      else cell += ch;
    }
    cells.push(cell.trim());
    return cells;
  });
}

/** x and y are the column numbers to use (0 is the first). */
export function analyse(rows: string[][], vin: number, x = 0, y = 1): Analysis | string {
  const [head0, ...body0] = rows;
  if (head0 && (Math.max(x, y) >= head0.length || x === y)) return 'Choose two different columns that exist in the table.';
  const head = head0 ? [head0[x], head0[y]] : head0;
  const body = body0.map((r) => [r[x] ?? '', r[y] ?? '']);
  if (!head || head.length < 2 || body.length < 3) return 'Enter a heading line and at least three readings.';
  const data = body.map((r) => [Number(r[0]), Number(r[1])] as [number, number]);
  if (data.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return 'The first two columns must be numbers only. Put units in the headings.';
  data.sort((a, b) => a[0] - b[0]);
  const [xName, yName] = head;

  if (/freq|hz|^f\b/i.test(xName)) {
    if (!(vin > 0) || data.some(([x, y]) => x <= 0 || y <= 0)) return 'Frequency response needs the input voltage, and positive frequencies and outputs.';
    const gain = data.map(([f, v]) => [f, v / vin] as [number, number]);
    const peak = gain.reduce((a, b) => (b[1] > a[1] ? b : a));
    const target = peak[1] / Math.SQRT2;
    let fc: number | null = null;
    for (let i = gain.indexOf(peak) + 1; i < gain.length; i++) {
      const [f0, g0] = gain[i - 1], [f1, g1] = gain[i];
      if (g1 <= target) { fc = f0 * Math.pow(f1 / f0, (g0 - target) / (g0 - g1)); break; }
    }
    const last = gain[gain.length - 1];
    return {
      calculations: [`Gain = Vo / Vin, with Vin = ${f3(vin)} V`, ...data.map(([f, v]) => `At ${f3(f)} Hz: ${f3(v)} / ${f3(vin)} = ${f3(v / vin)} (${(20 * Math.log10(v / vin)).toFixed(2)} dB)`),
        `Cut-off level = ${f3(peak[1])} / √2 = ${f3(target)}`, fc ? `Cut-off frequency (interpolated on a log scale) = ${f3(fc)} Hz` : 'The readings never fall to the cut-off level.'].join('\n'),
      findings: [`The largest gain was ${f3(peak[1])}, measured at ${f3(peak[0])} Hz.`, fc ? `The gain fell to ${f3(target)} at about ${f3(fc)} Hz.` : 'The sweep did not reach the cut-off point, so higher frequencies are needed.', `At ${f3(last[0])} Hz the gain was ${f3(last[1])}.`].join(' '),
      points: gain.map(([f, g]) => [f, 20 * Math.log10(g)]), xLabel: xName, yLabel: 'Gain (dB)', logX: true,
    };
  }

  const n = data.length, sx = data.reduce((s, d) => s + d[0], 0), sy = data.reduce((s, d) => s + d[1], 0);
  const sxx = data.reduce((s, d) => s + d[0] * d[0], 0), sxy = data.reduce((s, d) => s + d[0] * d[1], 0);
  const den = n * sxx - sx * sx;
  if (!den) return 'The first column needs at least two different values.';
  const m = (n * sxy - sx * sy) / den, c = (sy - m * sx) / n;
  const total = data.reduce((s, d) => s + (d[1] - sy / n) ** 2, 0), left = data.reduce((s, d) => s + (d[1] - m * d[0] - c) ** 2, 0);
  const r2 = total ? 1 - left / total : 1;
  return {
    calculations: `Least-squares line through ${n} readings\nSlope = ${f3(m)}\nIntercept = ${f3(c)}\nR² = ${r2.toFixed(4)}`,
    findings: `${yName} against ${xName} gave a slope of ${f3(m)} and an intercept of ${f3(c)} (R² = ${r2.toFixed(4)}).`,
    points: data, xLabel: xName, yLabel: yName, logX: false,
  };
}

/** Draws the graph on a white canvas so it prints cleanly in Word. */
export function drawGraph(a: Analysis): { url: string; width: number; height: number } {
  const W = 1000, H = 620, L = 100, B = 80, T = 30, R = 40;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  const tx = (x: number) => (a.logX ? Math.log10(x) : x);
  const xs = a.points.map((p) => tx(p[0])), ys = a.points.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const px = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R);
  const py = (v: number) => H - B - ((v - y0) / (y1 - y0 || 1)) * (H - B - T);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.font = '20px Calibri, Arial'; g.strokeStyle = '#ddd'; g.fillStyle = '#222';
  for (let i = 0; i <= 5; i++) {
    const vx = x0 + ((x1 - x0) * i) / 5, vy = y0 + ((y1 - y0) * i) / 5;
    g.beginPath(); g.moveTo(px(vx), T); g.lineTo(px(vx), H - B); g.moveTo(L, py(vy)); g.lineTo(W - R, py(vy)); g.stroke();
    g.textAlign = 'center'; g.fillText(f3(a.logX ? 10 ** vx : vx), px(vx), H - B + 28);
    g.textAlign = 'right'; g.fillText(f3(vy), L - 10, py(vy) + 6);
  }
  g.textAlign = 'center'; g.fillText(a.logX ? `${a.xLabel}, log scale` : a.xLabel, (L + W - R) / 2, H - 18);
  g.save(); g.translate(26, (T + H - B) / 2); g.rotate(-Math.PI / 2); g.fillText(a.yLabel, 0, 0); g.restore();
  g.strokeStyle = '#1f4e99'; g.fillStyle = '#1f4e99'; g.lineWidth = 3; g.beginPath();
  a.points.forEach((p, i) => (i ? g.lineTo(px(tx(p[0])), py(p[1])) : g.moveTo(px(tx(p[0])), py(p[1])))); g.stroke();
  a.points.forEach((p) => { g.beginPath(); g.arc(px(tx(p[0])), py(p[1]), 6, 0, 7); g.fill(); });
  return { url: cv.toDataURL('image/png'), width: W, height: H };
}
