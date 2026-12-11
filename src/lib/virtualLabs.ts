// Guided virtual experiments. Every number comes from the same equations a lab manual uses.

export interface ParamDef { id: string; label: string; unit: string; min: number; max: number; step: number; value: number; log?: boolean }
export interface ChoiceDef { id: string; label: string; value: string; options: { value: string; label: string }[] }
export interface Column { key: string; label: string; unit: string; digits: number }
export interface Series { key: string; label: string; color: string; axis?: 'left' | 'right' }
export interface Chart {
  xLabel: string; xLog?: boolean; yLabel: string; yRightLabel?: string; series: Series[]; data: Record<string, number>[];
  marker?: { x: number; y: number; label: string; series: string };
}
export interface RunResult {
  readouts: { label: string; value: string }[];
  chart: Chart;
  row: Record<string, number>;
  status?: { tone: 'ok' | 'warn'; text: string };
}
export interface Experiment {
  id: string; title: string; field: string; aim: string;
  theory: string[]; apparatus: string[]; procedure: string[];
  params: ParamDef[]; choices?: ChoiceDef[]; columns: Column[];
  run: (p: Record<string, number>, c: Record<string, string>) => RunResult;
  analyse: (rows: Record<string, number>[], p: Record<string, number>, c: Record<string, string>) => string[];
}

const GOLD = '#e9c46e', BLUE = '#8fa6c4', GREEN = '#68c995';

/** 4700 -> "4.7 k\u03A9", 0.0021 -> "2.1 mA" */
export function eng(v: number, unit: string): string {
  if (!Number.isFinite(v)) return '\u2013';
  if (v === 0) return `0 ${unit}`;
  const steps: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, '\u00B5'], [1e-9, 'n']];
  const a = Math.abs(v);
  const [scale, prefix] = steps.find(([s]) => a >= s * 0.9999) ?? steps[steps.length - 1];
  return `${Number((v / scale).toPrecision(4))} ${prefix}${unit}`;
}

const space = (a: number, b: number, n: number, log = false) =>
  Array.from({ length: n }, (_, i) => (log ? a * Math.pow(b / a, i / (n - 1)) : a + ((b - a) * i) / (n - 1)));

function fit(rows: Record<string, number>[], x: string, y: string) {
  const n = rows.length;
  const sx = rows.reduce((s, r) => s + r[x], 0), sy = rows.reduce((s, r) => s + r[y], 0);
  const sxx = rows.reduce((s, r) => s + r[x] * r[x], 0), sxy = rows.reduce((s, r) => s + r[x] * r[y], 0);
  const d = n * sxx - sx * sx;
  return Math.abs(d) < 1e-12 ? null : { slope: (n * sxy - sx * sy) / d, intercept: (sy - ((n * sxy - sx * sy) / d) * sx) / n };
}

/* ---------------------------- 1. Ohm's law ---------------------------- */
const ohm: Experiment = {
  id: 'ohm', title: "Ohm's law and meter errors", field: 'Circuits', aim: 'Measure a resistor from its V\u2013I characteristic, and see how the ammeter itself changes the reading.',
  theory: ["Ohm's law says V = I R. Plotting current against voltage gives a straight line whose slope is 1/R.", 'A real ammeter has a small resistance Ra in series with the circuit. A meter that reads the supply voltage and the current together sees R + Ra, not R, so small resistors show the biggest error.'],
  apparatus: ['Variable DC supply', 'Resistor under test', 'Ammeter in series (with its own resistance)', 'Voltmeter across the supply'],
  procedure: ['Set the resistor to about 470 \u03A9 and the ammeter resistance to 1 \u03A9.', 'Set the supply to 2 V and press Record. Repeat at 4, 6, 8 and 10 V.', 'Open the Readings tab and read the resistance fitted from your own table.', 'Change the resistor to 10 \u03A9 and record again. Compare the percentage error with the 470 \u03A9 case.'],
  params: [
    { id: 'r', label: 'Resistor R', unit: '\u03A9', min: 10, max: 10000, step: 1, value: 470, log: true },
    { id: 'v', label: 'Supply voltage', unit: 'V', min: 0, max: 20, step: 0.5, value: 5 },
    { id: 'ra', label: 'Ammeter resistance', unit: '\u03A9', min: 0, max: 50, step: 0.5, value: 1 },
  ],
  columns: [{ key: 'v', label: 'V', unit: 'V', digits: 2 }, { key: 'i', label: 'I', unit: 'mA', digits: 3 }, { key: 'rm', label: 'V/I', unit: '\u03A9', digits: 1 }],
  run: (p) => {
    const i = p.v / (p.r + p.ra);
    const rm = i > 0 ? p.v / i : p.r + p.ra;
    return {
      readouts: [{ label: 'Current', value: eng(i, 'A') }, { label: 'Power in R', value: eng(i * i * p.r, 'W') }, { label: 'Reading V/I', value: eng(rm, '\u03A9') }, { label: 'Meter error', value: `${(((rm - p.r) / p.r) * 100).toFixed(2)} %` }],
      chart: { xLabel: 'Voltage (V)', yLabel: 'Current (mA)', series: [{ key: 'i', label: 'I', color: GOLD }], data: space(0, 20, 41).map((x) => ({ x, i: (x / (p.r + p.ra)) * 1000 })), marker: { x: p.v, y: i * 1000, label: 'You are here', series: 'i' } },
      row: { v: p.v, i: i * 1000, rm },
      status: i * i * p.r > 0.25 ? { tone: 'warn', text: 'The resistor dissipates more than a quarter of a watt. A small carbon resistor would overheat.' } : { tone: 'ok', text: 'Within the rating of a quarter-watt resistor.' },
    };
  },
  analyse: (rows, p) => {
    if (rows.length < 2) return ['Record at least two readings at different voltages to fit a line.'];
    const f = fit(rows, 'i', 'v'); // V = R I (I in mA -> R in kOhm)
    if (!f) return ['Record the readings at different voltages.'];
    const r = f.slope * 1000;
    return [`Fitted resistance from your table: ${eng(r, '\u03A9')} (V against I, slope).`, `The resistor is ${eng(p.r, '\u03A9')}, so the reading is ${(((r - p.r) / p.r) * 100).toFixed(2)} % off. That difference is the ammeter's own resistance of ${eng(p.ra, '\u03A9')}.`];
  },
};

/* ---------------------------- 2. Zener regulator ---------------------------- */
function zenerPoint(vin: number, rs: number, rl: number, vz: number, rz: number) {
  const vout = (vin / rs + vz / rz) / (1 / rs + 1 / rz + 1 / rl);
  if (vout >= vz) { const iz = (vout - vz) / rz; const is = (vin - vout) / rs; return { vout, iz, is, il: vout / rl, on: true }; }
  const v = (vin * rl) / (rs + rl);
  return { vout: v, iz: 0, is: (vin - v) / rs, il: v / rl, on: false };
}
const zener: Experiment = {
  id: 'zener', title: 'Zener diode voltage regulator', field: 'Electronics', aim: 'See a Zener hold the output steady while the input and the load change, and find where it stops regulating.',
  theory: ['Above its breakdown voltage Vz a Zener conducts hard and holds the voltage across it almost constant. A series resistor Rs sets the current from the input.', 'Line regulation is how little the output moves when the input changes. Load regulation is how little it moves when the load changes. The Zener stops regulating when the current through it falls to about zero, either because the input is too low or the load takes too much.'],
  apparatus: ['Variable DC supply', 'Series resistor Rs', 'Zener diode', 'Load resistor RL', 'Voltmeter and ammeter'],
  procedure: ['Keep Rs = 220 \u03A9, RL = 1 k\u03A9 and Vz = 5.1 V. Set the input to 8 V and press Record, then 12, 16 and 20 V.', 'Read the line regulation from the Readings tab.', 'Set the input back to 15 V and record RL = 2 k\u03A9, 1 k\u03A9, 470 \u03A9 and 220 \u03A9.', 'Find the smallest load at which the output stays near Vz.'],
  params: [
    { id: 'vin', label: 'Input voltage', unit: 'V', min: 0, max: 30, step: 0.5, value: 15 },
    { id: 'rs', label: 'Series resistor Rs', unit: '\u03A9', min: 50, max: 2000, step: 10, value: 220, log: true },
    { id: 'rl', label: 'Load RL', unit: '\u03A9', min: 100, max: 10000, step: 10, value: 1000, log: true },
    { id: 'vz', label: 'Zener voltage Vz', unit: 'V', min: 3.3, max: 12, step: 0.1, value: 5.1 },
    { id: 'rz', label: 'Zener resistance Rz', unit: '\u03A9', min: 1, max: 50, step: 1, value: 10 },
  ],
  choices: [{ id: 'sweep', label: 'Graph shows', value: 'line', options: [{ value: 'line', label: 'Output against input' }, { value: 'load', label: 'Output against load' }] }],
  columns: [{ key: 'vin', label: 'Vin', unit: 'V', digits: 1 }, { key: 'rl', label: 'RL', unit: '\u03A9', digits: 0 }, { key: 'vout', label: 'Vout', unit: 'V', digits: 3 }, { key: 'iz', label: 'Iz', unit: 'mA', digits: 2 }],
  run: (p, c) => {
    const pt = zenerPoint(p.vin, p.rs, p.rl, p.vz, p.rz);
    const pz = pt.vout * pt.iz;
    const line = c.sweep !== 'load';
    const data = line
      ? space(0, 30, 61).map((x) => ({ x, v: zenerPoint(x, p.rs, p.rl, p.vz, p.rz).vout }))
      : space(100, 10000, 80, true).map((x) => ({ x, v: zenerPoint(p.vin, p.rs, x, p.vz, p.rz).vout }));
    return {
      readouts: [{ label: 'Output voltage', value: eng(pt.vout, 'V') }, { label: 'Zener current', value: eng(pt.iz, 'A') }, { label: 'Load current', value: eng(pt.il, 'A') }, { label: 'Zener power', value: eng(pz, 'W') }],
      chart: { xLabel: line ? 'Input voltage (V)' : 'Load resistance (\u03A9)', xLog: !line, yLabel: 'Output voltage (V)', series: [{ key: 'v', label: 'Vout', color: GOLD }], data, marker: { x: line ? p.vin : p.rl, y: pt.vout, label: 'You are here', series: 'v' } },
      row: { vin: p.vin, rl: p.rl, vout: pt.vout, iz: pt.iz * 1000 },
      status: !pt.on || pt.iz < 0.005 ? { tone: 'warn', text: 'The Zener has stopped regulating: its current is too low, so the output follows the input and the load.' } : pz > 0.5 ? { tone: 'warn', text: 'The Zener dissipates more than 0.5 W, above the rating of a common 500 mW part.' } : { tone: 'ok', text: 'Regulating: the Zener is conducting and the output sits close to Vz.' },
    };
  },
  analyse: (rows) => {
    const out: string[] = [];
    const sameRl = rows.filter((r) => Math.abs(r.rl - rows[rows.length - 1].rl) < 1e-9);
    if (sameRl.length >= 2) {
      const a = sameRl.reduce((m, r) => (r.vin < m.vin ? r : m)), b = sameRl.reduce((m, r) => (r.vin > m.vin ? r : m));
      if (b.vin > a.vin) out.push(`Line regulation at RL = ${eng(a.rl, '\u03A9')}: the output moved ${((b.vout - a.vout) * 1000).toFixed(1)} mV for a ${(b.vin - a.vin).toFixed(1)} V change at the input, which is ${(((b.vout - a.vout) * 1000) / (b.vin - a.vin)).toFixed(1)} mV per volt.`);
    }
    const sameVin = rows.filter((r) => Math.abs(r.vin - rows[rows.length - 1].vin) < 1e-9);
    if (sameVin.length >= 2) {
      const a = sameVin.reduce((m, r) => (r.rl < m.rl ? r : m)), b = sameVin.reduce((m, r) => (r.rl > m.rl ? r : m));
      if (b.rl > a.rl) out.push(`Load regulation at Vin = ${sameVin[0].vin} V: the output changed ${((b.vout - a.vout) * 1000).toFixed(1)} mV between RL = ${eng(a.rl, '\u03A9')} and ${eng(b.rl, '\u03A9')}.`);
    }
    return out.length ? out : ['Record readings at several input voltages (same load), then at several loads (same input), to get the line and load regulation.'];
  },
};

/* ---------------------------- 3. BJT bias ---------------------------- */
function bjtBias(vcc: number, r1: number, r2: number, rc: number, re: number, beta: number) {
  const vth = (vcc * r2) / (r1 + r2), rth = (r1 * r2) / (r1 + r2);
  let ib = Math.max(0, (vth - 0.7) / (rth + (beta + 1) * re));
  let ic = beta * ib;
  let vce = vcc - ic * rc - (ic + ib) * re;
  let region = 'Active';
  if (ib === 0) region = 'Cut-off';
  else if (vce < 0.2) { ic = (vcc - 0.2) / (rc + re); vce = 0.2; region = 'Saturation'; ib = Math.min(ib, ic / beta + 1e-12); }
  return { vth, rth, ib: region === 'Saturation' ? (vth - 0.7 - (ic) * re) / rth : ib, ic, vce, region, ie: ic + ib };
}
const bjt: Experiment = {
  id: 'bjt', title: 'BJT common-emitter bias and gain', field: 'Electronics', aim: 'Set the DC operating point of a transistor with voltage-divider bias and see how the load line, the Q-point and the gain respond.',
  theory: ['The divider R1, R2 sets the base voltage. The emitter resistor makes the collector current almost independent of \u03B2, because a rise in current lifts the emitter voltage and pulls the base current back.', 'The DC load line is IC = (Vcc \u2212 VCE) / (RC + RE). The Q-point is where the transistor curve crosses it. For the best swing it should sit near the middle of the line. The small-signal gain is about \u2212RC / (re + RE\u2032), where re = 25 mV / IE and RE\u2032 is the emitter resistance not bypassed by a capacitor.'],
  apparatus: ['NPN transistor', 'Bias divider R1, R2', 'Collector resistor RC, emitter resistor RE', 'DC supply Vcc', 'Optional emitter bypass capacitor'],
  procedure: ['Start with Vcc = 12 V, R1 = 47 k\u03A9, R2 = 10 k\u03A9, RC = 2.2 k\u03A9, RE = 1 k\u03A9, \u03B2 = 150. Press Record.', 'Change \u03B2 to 80 and then 250 and record each. Read how little IC moves.', 'Lower R2 until VCE falls below 0.2 V and note the region change to saturation.', 'Switch the emitter bypass off and see how much the gain drops.'],
  params: [
    { id: 'vcc', label: 'Supply Vcc', unit: 'V', min: 5, max: 24, step: 0.5, value: 12 },
    { id: 'r1', label: 'R1', unit: '\u03A9', min: 10000, max: 100000, step: 500, value: 47000, log: true },
    { id: 'r2', label: 'R2', unit: '\u03A9', min: 1000, max: 50000, step: 100, value: 10000, log: true },
    { id: 'rc', label: 'RC', unit: '\u03A9', min: 100, max: 10000, step: 10, value: 2200, log: true },
    { id: 're', label: 'RE', unit: '\u03A9', min: 100, max: 5000, step: 10, value: 1000, log: true },
    { id: 'beta', label: 'Gain \u03B2', unit: '', min: 50, max: 300, step: 5, value: 150 },
  ],
  choices: [{ id: 'bypass', label: 'Emitter bypass capacitor', value: 'yes', options: [{ value: 'yes', label: 'Fitted' }, { value: 'no', label: 'Removed' }] }],
  columns: [{ key: 'beta', label: '\u03B2', unit: '', digits: 0 }, { key: 'ib', label: 'IB', unit: '\u00B5A', digits: 1 }, { key: 'ic', label: 'IC', unit: 'mA', digits: 3 }, { key: 'vce', label: 'VCE', unit: 'V', digits: 2 }],
  run: (p, c) => {
    const q = bjtBias(p.vcc, p.r1, p.r2, p.rc, p.re, p.beta);
    const re25 = q.ie > 0 ? 0.025 / q.ie : Infinity;
    const gain = q.region === 'Cut-off' ? 0 : -p.rc / (re25 + (c.bypass === 'yes' ? 0 : p.re));
    const iMax = p.vcc / (p.rc + p.re);
    const curve = q.region === 'Cut-off' ? 0 : q.ib * p.beta;
    return {
      readouts: [{ label: 'Base voltage', value: eng(0.7 + q.ie * p.re, 'V') }, { label: 'Collector current', value: eng(q.ic, 'A') }, { label: 'VCE', value: eng(q.vce, 'V') }, { label: 'Region', value: q.region }, { label: 'Base current', value: eng(q.ib, 'A') }, { label: 'Voltage gain', value: `${gain.toFixed(1)} V/V` }],
      chart: {
        xLabel: 'VCE (V)', yLabel: 'IC (mA)',
        series: [{ key: 'load', label: 'DC load line', color: BLUE }, { key: 'dev', label: `Transistor at IB = ${(q.ib * 1e6).toFixed(1)} \u00B5A`, color: GOLD }],
        data: space(0, p.vcc, 60).map((x) => ({ x, load: Math.max(0, ((p.vcc - x) / (p.rc + p.re)) * 1000), dev: Math.min(iMax * 1000 * 1.2, curve * (1 - Math.exp(-x / 0.08)) * 1000) })),
        marker: { x: q.vce, y: q.ic * 1000, label: 'Q-point', series: 'load' },
      },
      row: { beta: p.beta, ib: q.ib * 1e6, ic: q.ic * 1000, vce: q.vce },
      status: q.region === 'Cut-off' ? { tone: 'warn', text: 'Cut-off: the base voltage is below 0.7 V, so the transistor is off.' } : q.region === 'Saturation' ? { tone: 'warn', text: 'Saturation: VCE has collapsed to about 0.2 V. The collector current is set by the resistors, not by \u03B2, and the amplifier clips.' } : q.vce < p.vcc * 0.25 || q.vce > p.vcc * 0.75 ? { tone: 'warn', text: 'Active, but the Q-point is far from the middle of the load line, so the output will clip early on one side.' } : { tone: 'ok', text: 'Active and near the middle of the load line: good room to swing both ways.' },
    };
  },
  analyse: (rows) => {
    if (rows.length < 2) return ['Record the same circuit at two or more values of \u03B2 to see how stable the bias is.'];
    const a = rows.reduce((m, r) => (r.beta < m.beta ? r : m)), b = rows.reduce((m, r) => (r.beta > m.beta ? r : m));
    if (b.beta === a.beta) return ['Change \u03B2 between readings.'];
    return [`\u03B2 changed by ${(((b.beta - a.beta) / a.beta) * 100).toFixed(0)} % (${a.beta} to ${b.beta}), and IC moved by ${(((b.ic - a.ic) / a.ic) * 100).toFixed(1)} % (${a.ic.toFixed(3)} mA to ${b.ic.toFixed(3)} mA).`, 'A small change in IC against a large change in \u03B2 is exactly what the emitter resistor and the stiff divider are for.'];
  },
};

/* ---------------------------- 4. Op-amp amplifier ---------------------------- */
const opamp: Experiment = {
  id: 'opamp', title: 'Op-amp inverting and non-inverting amplifier', field: 'Electronics', aim: 'Set the gain with two resistors, watch the output clip at the supply rails, and see the bandwidth fall as the gain rises.',
  theory: ['With negative feedback the gain depends only on the resistors: \u2212Rf / Rin for the inverting amplifier and 1 + Rf / Rin for the non-inverting one.', 'The output cannot go beyond the supply rails (about 1.5 V inside them for a general-purpose op-amp). The gain\u2013bandwidth product is constant, so the bandwidth is about GBW divided by the gain (1 + Rf / Rin). This op-amp has GBW = 1 MHz.'],
  apparatus: ['Op-amp (GBW 1 MHz)', 'Feedback resistor Rf, input resistor Rin', '\u00B1 supply rails', 'Signal generator and oscilloscope'],
  procedure: ['Choose the inverting amplifier with Rf = 47 k\u03A9, Rin = 4.7 k\u03A9, 0.5 V input at 1 kHz. Record.', 'Raise the input to 1.5 V and note the clipped output and the status message.', 'Choose non-inverting and compare the gain and the phase of the output.', 'Raise the frequency to 100 kHz and record. The output shrinks as the bandwidth limit is reached.'],
  params: [
    { id: 'rf', label: 'Feedback Rf', unit: '\u03A9', min: 1000, max: 1000000, step: 100, value: 47000, log: true },
    { id: 'rin', label: 'Input Rin', unit: '\u03A9', min: 1000, max: 100000, step: 100, value: 4700, log: true },
    { id: 'vin', label: 'Input amplitude', unit: 'V', min: 0.05, max: 5, step: 0.05, value: 0.5 },
    { id: 'rail', label: 'Supply rails \u00B1', unit: 'V', min: 5, max: 15, step: 1, value: 12 },
    { id: 'f', label: 'Frequency', unit: 'Hz', min: 100, max: 100000, step: 100, value: 1000, log: true },
  ],
  choices: [{ id: 'cfg', label: 'Configuration', value: 'inv', options: [{ value: 'inv', label: 'Inverting' }, { value: 'non', label: 'Non-inverting' }] }],
  columns: [{ key: 'gain', label: 'Gain', unit: 'V/V', digits: 2 }, { key: 'f', label: 'f', unit: 'Hz', digits: 0 }, { key: 'vin', label: 'Vin(pk)', unit: 'V', digits: 2 }, { key: 'vout', label: 'Vout(pk)', unit: 'V', digits: 3 }],
  run: (p, c) => {
    const inv = c.cfg !== 'non';
    const ideal = inv ? -p.rf / p.rin : 1 + p.rf / p.rin;
    const noise = 1 + p.rf / p.rin;
    const bw = 1e6 / noise;
    const mag = Math.abs(ideal) / Math.sqrt(1 + (p.f / bw) ** 2);
    const lag = -Math.atan(p.f / bw);
    const sat = p.rail - 1.5;
    const raw = mag * p.vin;
    const peak = Math.min(raw, sat);
    const T = 1 / p.f;
    const data = space(0, 2 * T, 200).map((t) => {
      const vi = p.vin * Math.sin(2 * Math.PI * p.f * t);
      const vo = (ideal < 0 ? -1 : 1) * mag * p.vin * Math.sin(2 * Math.PI * p.f * t + lag);
      return { x: t * 1000, vin: vi, vout: Math.max(-sat, Math.min(sat, vo)) };
    });
    return {
      readouts: [{ label: 'Gain (ideal)', value: `${ideal.toFixed(2)} V/V` }, { label: 'Gain (dB)', value: `${(20 * Math.log10(Math.abs(ideal))).toFixed(1)} dB` }, { label: 'Bandwidth', value: eng(bw, 'Hz') }, { label: 'Output peak', value: eng(peak, 'V') }],
      chart: { xLabel: 'Time (ms)', yLabel: 'Voltage (V)', series: [{ key: 'vin', label: 'Input', color: BLUE }, { key: 'vout', label: 'Output', color: GOLD }], data },
      row: { gain: ideal, f: p.f, vin: p.vin, vout: peak },
      status: raw > sat ? { tone: 'warn', text: `The output wants ${raw.toFixed(1)} V but the rails only allow about \u00B1${sat.toFixed(1)} V, so the peaks are clipped.` } : p.f > bw ? { tone: 'warn', text: 'The signal is above the bandwidth of this stage, so the gain is falling and the output lags the input.' } : { tone: 'ok', text: 'Linear: no clipping and the frequency is inside the bandwidth.' },
    };
  },
  analyse: (rows) => {
    const low = rows.filter((r) => r.vout < 10 && r.vin > 0);
    if (!low.length) return ['Record some readings that do not clip to measure the gain.'];
    const g = low.map((r) => r.vout / r.vin);
    return [`Measured gain from your table: ${(g.reduce((a, b) => a + b, 0) / g.length).toFixed(2)} (output peak divided by input peak, averaged over ${g.length} reading${g.length === 1 ? '' : 's'}).`, 'Readings taken at high frequency or with clipping will pull this below the ideal resistor-ratio gain.'];
  },
};

/* ---------------------------- 5. Maximum power transfer ---------------------------- */
const mpt: Experiment = {
  id: 'mpt', title: 'Maximum power transfer', field: 'Circuits', aim: 'Find the load that draws the most power from a source with internal resistance, and see what that costs in efficiency.',
  theory: ['A source with EMF Vs and internal resistance Rs delivers P = Vs\u00B2 RL / (Rs + RL)\u00B2 to a load RL. The power is largest when RL = Rs, and then P(max) = Vs\u00B2 / (4 Rs).', 'At that point the load gets only half of the total power, so the efficiency is 50 %. Power systems keep RL much larger than Rs to waste little; signal and radio circuits match RL to Rs to get the most power out.'],
  apparatus: ['Source with internal resistance Rs', 'Variable load RL', 'Ammeter and voltmeter'],
  procedure: ['Set Vs = 12 V and Rs = 50 \u03A9. Record the load power at RL = 10, 25, 50, 100 and 250 \u03A9.', 'Open the Readings tab and find which load gave the highest power.', 'Change Rs to 200 \u03A9 and repeat. The peak should move with Rs.', 'Compare the efficiency at the peak with the efficiency at RL = 10 Rs.'],
  params: [
    { id: 'vs', label: 'Source EMF Vs', unit: 'V', min: 1, max: 24, step: 0.5, value: 12 },
    { id: 'rs', label: 'Internal resistance Rs', unit: '\u03A9', min: 1, max: 1000, step: 1, value: 50, log: true },
    { id: 'rl', label: 'Load RL', unit: '\u03A9', min: 1, max: 5000, step: 1, value: 20, log: true },
  ],
  columns: [{ key: 'rl', label: 'RL', unit: '\u03A9', digits: 0 }, { key: 'pl', label: 'PL', unit: 'mW', digits: 2 }, { key: 'eff', label: '\u03B7', unit: '%', digits: 1 }],
  run: (p) => {
    const at = (rl: number) => { const i = p.vs / (p.rs + rl); return { i, pl: i * i * rl, eff: (rl / (p.rs + rl)) * 100 }; };
    const now = at(p.rl);
    const pmax = (p.vs * p.vs) / (4 * p.rs);
    return {
      readouts: [{ label: 'Load current', value: eng(now.i, 'A') }, { label: 'Load voltage', value: eng(now.i * p.rl, 'V') }, { label: 'Load power', value: eng(now.pl, 'W') }, { label: 'Efficiency', value: `${now.eff.toFixed(1)} %` }, { label: 'Best RL', value: eng(p.rs, '\u03A9') }, { label: 'Maximum power', value: eng(pmax, 'W') }],
      chart: { xLabel: 'Load resistance (\u03A9)', xLog: true, yLabel: 'Load power (mW)', yRightLabel: 'Efficiency (%)', series: [{ key: 'pl', label: 'Load power', color: GOLD }, { key: 'eff', label: 'Efficiency', color: GREEN, axis: 'right' }], data: space(1, 5000, 120, true).map((x) => ({ x, pl: at(x).pl * 1000, eff: at(x).eff })), marker: { x: p.rl, y: now.pl * 1000, label: 'You are here', series: 'pl' } },
      row: { rl: p.rl, pl: now.pl * 1000, eff: now.eff },
      status: Math.abs(Math.log(p.rl / p.rs)) < 0.1 ? { tone: 'ok', text: 'Matched: RL equals Rs, so the load is receiving the most power it can.' } : { tone: 'ok', text: p.rl > p.rs ? 'RL is above Rs: more efficient, but less power than the maximum.' : 'RL is below Rs: less power than the maximum and less than half the efficiency.' },
    };
  },
  analyse: (rows, p) => {
    if (rows.length < 2) return ['Record at least three loads on either side of Rs to find the peak.'];
    const best = rows.reduce((m, r) => (r.pl > m.pl ? r : m));
    return [`Highest power in your table: ${best.pl.toFixed(2)} mW at RL = ${eng(best.rl, '\u03A9')}, with an efficiency of ${best.eff.toFixed(1)} %.`, `Theory predicts the peak at RL = Rs = ${eng(p.rs, '\u03A9')} with ${((p.vs * p.vs) / (4 * p.rs) * 1000).toFixed(2)} mW. ${Math.abs(Math.log(best.rl / p.rs)) < 0.35 ? 'Your best reading is close to it.' : 'Record a load closer to Rs to see the peak.'}`];
  },
};

export const EXPERIMENTS: Experiment[] = [ohm, mpt, zener, bjt, opamp];

export function defaultsOf(e: Experiment) {
  return {
    params: Object.fromEntries(e.params.map((p) => [p.id, p.value])) as Record<string, number>,
    choices: Object.fromEntries((e.choices ?? []).map((c) => [c.id, c.value])) as Record<string, string>,
  };
}

export function reportHtml(e: Experiment, params: Record<string, number>, choices: Record<string, string>, rows: Record<string, number>[], observations: string, conclusion: string): string {
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string);
  const list = (a: string[], tag = 'ul') => `<${tag}>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</${tag}>`;
  const settings = e.params.map((d) => `${d.label} = ${d.unit ? eng(params[d.id], d.unit) : params[d.id]}`).concat((e.choices ?? []).map((c) => `${c.label}: ${c.options.find((o) => o.value === choices[c.id])?.label}`));
  const head = e.columns.map((c) => `<th>${esc(c.label)}${c.unit ? ` (${esc(c.unit)})` : ''}</th>`).join('');
  const body = rows.map((r) => `<tr>${e.columns.map((c) => `<td>${r[c.key].toFixed(c.digits)}</td>`).join('')}</tr>`).join('');
  return `<!doctype html><meta charset="utf-8"><title>${esc(e.title)}</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#16171a}h1{font-size:24px}h2{font-size:14px;letter-spacing:.1em;text-transform:uppercase;color:#8d6618;margin-top:28px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #cfd2d8;padding:6px 10px;text-align:right}th{background:#f2f3f5}</style>
<h1>${esc(e.title)}</h1><p>${esc(e.field)} &middot; virtual laboratory report</p>
<h2>Aim</h2><p>${esc(e.aim)}</p><h2>Apparatus</h2>${list(e.apparatus)}<h2>Theory</h2>${e.theory.map((t) => `<p>${esc(t)}</p>`).join('')}
<h2>Settings</h2>${list(settings)}<h2>Procedure</h2>${list(e.procedure, 'ol')}
<h2>Readings</h2>${rows.length ? `<table><tr>${head}</tr>${body}</table>` : '<p>No readings recorded.</p>'}
<h2>Analysis</h2>${list(e.analyse(rows, params, choices))}<h2>Observations</h2><p>${esc(observations || 'None written.')}</p><h2>Conclusion</h2><p>${esc(conclusion || 'None written.')}</p>`;
}
