// The former Model Library, rebuilt as guided experiments so every model has a lab sheet and readings.
import { eng, type Column, type Experiment, type ParamDef, type RunResult } from './virtualLabs';

const GOLD = '#e9c46e', BLUE = '#8fa6c4', GREEN = '#68c995';
type Row = Record<string, number>;
const P = (id: string, label: string, unit: string, min: number, max: number, step: number, value: number, log = false): ParamDef => ({ id, label, unit, min, max, step, value, log });
const C = (key: string, label: string, unit: string, digits = 3): Column => ({ key, label, unit, digits });
const choice = (id: string, label: string, options: [string, string][]) => ({ id, label, value: options[0][0], options: options.map(([value, l]) => ({ value, label: l })) });
const range = (a: number, b: number, n: number, log = false) => Array.from({ length: n }, (_, i) => (log ? a * Math.pow(b / a, i / (n - 1)) : a + ((b - a) * i) / (n - 1)));
const ok = (text: string) => ({ tone: 'ok' as const, text });
const warn = (text: string) => ({ tone: 'warn' as const, text });
const count = (rows: Row[], line: (rows: Row[]) => string[]) => (rows.length < 3 ? [`Record at least three readings (${rows.length} so far).`] : line(rows));

/* RC and RL share one shape: an exponential with time constant tau */
function firstOrder(kind: 'rc' | 'rl', p: Row, falling: boolean): RunResult {
  const tau = kind === 'rc' ? p.r * p.c : p.l / p.r;
  const at = (n: number) => {
    const e = Math.exp(-n);
    const main = falling ? e : 1 - e; // fraction of the final value
    return kind === 'rc'
      ? { v: p.v * main, i: ((falling ? -1 : 1) * p.v * e * 1000) / p.r }
      : { v: (falling ? -1 : 1) * p.v * e, i: (p.v * main * 1000) / p.r };
  };
  const now = at(p.n);
  const vName = kind === 'rc' ? 'Capacitor voltage' : 'Inductor voltage';
  return {
    readouts: [{ label: 'Time constant', value: eng(tau, 's') }, { label: 'Time now', value: eng(p.n * tau, 's') }, { label: vName, value: eng(now.v, 'V') }, { label: 'Current', value: eng(now.i / 1000, 'A') }],
    chart: {
      xLabel: 'Time (time constants)', yLabel: `${vName} (V)`, yRightLabel: 'Current (mA)',
      series: [{ key: 'v', label: vName, color: GOLD }, { key: 'i', label: 'Current (mA)', color: BLUE, axis: 'right' }],
      data: range(0, 5, 101).map((x) => ({ x, ...at(x) })),
      marker: { x: p.n, y: now.v, label: 'Now', series: 'v' },
    },
    row: { t: p.n * tau * 1000, v: now.v, i: now.i },
    status: p.n >= 5 ? ok('After five time constants the circuit has settled to within 1 %.') : ok(`${((1 - Math.exp(-p.n)) * 100).toFixed(1)} % of the change is complete.`),
  };
}

const rc: Experiment = {
  id: 'rc', title: 'RC charging and discharging', field: 'Transients', aim: 'Measure how a capacitor charges and discharges through a resistor, and find the time constant.',
  theory: ['The time constant is τ = RC.', 'Charging: v = V(1 − e^(−t/τ)). Discharging: v = V e^(−t/τ). The current is largest at t = 0 and decays with the same τ.'],
  apparatus: ['DC supply', 'Resistor', 'Capacitor', 'Changeover switch', 'Voltmeter and ammeter', 'Stopwatch or oscilloscope'],
  procedure: ['Set the supply, resistor and capacitor.', 'Move the time slider to 0.5τ and press Record reading. Repeat at 1τ, 2τ, 3τ, 4τ and 5τ.', 'Switch to Discharge and compare the curve and the sign of the current.'],
  params: [P('v', 'Supply voltage', 'V', 1, 30, 0.5, 10), P('r', 'Resistance R', 'Ω', 100, 1e6, 100, 10000, true), P('c', 'Capacitance C', 'F', 1e-9, 1e-3, 1e-9, 1e-4, true), P('n', 'Time (× τ)', '', 0, 5, 0.1, 1)],
  choices: [choice('mode', 'Switch position', [['charge', 'Charge'], ['discharge', 'Discharge']])],
  columns: [C('t', 't', 'ms'), C('v', 'vC', 'V'), C('i', 'i', 'mA', 4)],
  run: (p, c) => firstOrder('rc', p, c.mode === 'discharge'),
  analyse: (rows, p) => count(rows, () => [`Theory gives τ = ${eng(p.r * p.c, 's')}. On your curve, the reading at t = τ should be 63.2 % (charging) or 36.8 % (discharging) of the supply.`]),
};

const rl: Experiment = {
  id: 'rl', title: 'RL current rise and decay', field: 'Transients', aim: 'Measure how current builds and collapses in an inductive circuit.',
  theory: ['The time constant is τ = L/R.', 'Rising: i = (V/R)(1 − e^(−t/τ)). Decaying: i = (V/R) e^(−t/τ). The inductor voltage reverses on decay because the inductor opposes the change.'],
  apparatus: ['DC supply', 'Resistor', 'Inductor', 'Switch with a freewheel path', 'Oscilloscope'],
  procedure: ['Set the supply, resistor and inductor.', 'Record the current at 0.5τ, 1τ, 2τ, 3τ and 5τ.', 'Switch to Decay and note the sign of the inductor voltage.'],
  params: [P('v', 'Supply voltage', 'V', 1, 30, 0.5, 12), P('r', 'Resistance R', 'Ω', 1, 10000, 1, 100, true), P('l', 'Inductance L', 'H', 1e-4, 10, 1e-4, 0.5, true), P('n', 'Time (× τ)', '', 0, 5, 0.1, 1)],
  choices: [choice('mode', 'Switch position', [['rise', 'Energise'], ['decay', 'Decay']])],
  columns: [C('t', 't', 'ms'), C('i', 'i', 'mA'), C('v', 'vL', 'V')],
  run: (p, c) => firstOrder('rl', p, c.mode === 'decay'),
  analyse: (rows, p) => count(rows, () => [`Theory gives τ = ${eng(p.l / p.r, 's')} and a final current of ${eng(p.v / p.r, 'A')}. Compare both with your table.`]),
};

function rlcModel(p: Row) {
  const a = p.r / (2 * p.l), w0 = 1 / Math.sqrt(p.l * p.c), zeta = a / w0;
  const critical = Math.abs(zeta - 1) < 0.01;
  const root = Math.sqrt(Math.abs(a * a - w0 * w0));
  const s1 = -a + root, s2 = -a - root;
  const at = (t: number): { v: number; i: number } => {
    const d = Math.exp(-a * t);
    if (critical) return { v: p.v * (1 - d * (1 + a * t)), i: (p.v / p.l) * t * d * 1000 };
    if (zeta < 1) return { v: p.v * (1 - d * (Math.cos(root * t) + (a / root) * Math.sin(root * t))), i: (p.v / (p.l * root)) * d * Math.sin(root * t) * 1000 };
    return { v: p.v * (1 + (s2 * Math.exp(s1 * t) - s1 * Math.exp(s2 * t)) / (s1 - s2)), i: (p.v / (p.l * (s1 - s2))) * (Math.exp(s1 * t) - Math.exp(s2 * t)) * 1000 };
  };
  const span = zeta < 1 && !critical ? Math.min(7 / a, (16 * Math.PI) / w0) : 7 / Math.abs(critical ? a : s1);
  return { zeta, w0, at, span, critical };
}

const rlc: Experiment = {
  id: 'rlc', title: 'Series RLC step response', field: 'Transients', aim: 'See how resistance turns an oscillating response into a slow one, and find critical damping.',
  theory: ['Natural frequency ω0 = 1/√(LC). Damping ratio ζ = (R/2)√(C/L).', 'ζ < 1 is underdamped and rings. ζ = 1 is critically damped, the fastest rise without overshoot. ζ > 1 is overdamped.'],
  apparatus: ['Step source', 'Decade resistance box', 'Inductor', 'Capacitor', 'Oscilloscope'],
  procedure: ['Start with a small resistance and record the capacitor voltage at several instants.', 'Raise R until the overshoot just disappears.', 'Compare that resistance with 2√(L/C).'],
  params: [P('v', 'Step voltage', 'V', 1, 30, 0.5, 10), P('r', 'Resistance R', 'Ω', 1, 5000, 1, 50, true), P('l', 'Inductance L', 'H', 1e-4, 1, 1e-4, 0.1, true), P('c', 'Capacitance C', 'F', 1e-8, 1e-3, 1e-8, 1e-5, true), P('n', 'Time cursor', '%', 0, 100, 1, 25)],
  columns: [C('t', 't', 'ms'), C('v', 'vC', 'V'), C('i', 'i', 'mA'), C('z', 'ζ', '')],
  run: (p) => {
    const m = rlcModel(p), t = (p.n / 100) * m.span, now = m.at(t);
    const kind = m.critical ? 'Critically damped' : m.zeta < 1 ? 'Underdamped' : 'Overdamped';
    return {
      readouts: [{ label: 'Damping ratio', value: m.zeta.toFixed(3) }, { label: 'Natural frequency', value: eng(m.w0 / (2 * Math.PI), 'Hz') }, { label: 'vC at cursor', value: eng(now.v, 'V') }, { label: 'Critical R', value: eng(2 * Math.sqrt(p.l / p.c), 'Ω') }],
      chart: { xLabel: 'Time (ms)', yLabel: 'Capacitor voltage (V)', yRightLabel: 'Current (mA)', series: [{ key: 'v', label: 'vC', color: GOLD }, { key: 'i', label: 'Current (mA)', color: BLUE, axis: 'right' }], data: range(0, m.span, 241).map((s) => ({ x: s * 1000, ...m.at(s) })), marker: { x: t * 1000, y: now.v, label: 'Cursor', series: 'v' } },
      row: { t: t * 1000, v: now.v, i: now.i, z: m.zeta },
      status: m.zeta < 1 && !m.critical ? ok(`${kind}: expect an overshoot of ${(100 * Math.exp((-Math.PI * m.zeta) / Math.sqrt(1 - m.zeta * m.zeta))).toFixed(1)} %.`) : ok(`${kind}: no overshoot.`),
    };
  },
  analyse: (rows, p) => count(rows, (r) => [`Highest capacitor voltage in your table: ${Math.max(...r.map((x) => x.v)).toFixed(2)} V for a ${p.v} V step.`]),
};

function diodeCurrent(v: number, p: Row) {
  const T = p.temp + 273.15, k = 8.617333e-5; // Boltzmann constant in eV/K
  const is = 1e-12 * Math.pow(T / 298.15, 3) * Math.exp((1.12 / (p.n * k)) * (1 / 298.15 - 1 / T));
  return is * (Math.exp(v / (p.n * k * T)) - 1);
}
const diode: Experiment = {
  id: 'diode', title: 'Diode I–V characteristic', field: 'Electronics', aim: 'Plot the forward characteristic of a silicon junction and see the effect of temperature.',
  theory: ['Shockley equation: I = IS (e^(V / nVT) − 1), with VT = kT/q, about 25.7 mV at 25 °C.', 'IS rises steeply with temperature, so the forward voltage at a given current falls by roughly 2 mV per °C.'],
  apparatus: ['Variable DC supply', 'Series resistor', 'Silicon diode', 'Voltmeter', 'Milliammeter'],
  procedure: ['At 25 °C record the current from 0.40 V to 0.70 V in 0.05 V steps.', 'Raise the temperature to 75 °C and repeat.', 'Compare the voltage needed for 1 mA.'],
  params: [P('v', 'Forward voltage', 'V', 0, 0.8, 0.01, 0.6), P('n', 'Ideality factor', '', 1, 2, 0.05, 1), P('temp', 'Temperature (°C)', '', -20, 100, 5, 25)],
  columns: [C('v', 'V', 'V', 2), C('i', 'I', 'mA', 5), C('temp', 'T', '°C', 0)],
  run: (p) => {
    const i = diodeCurrent(p.v, p) * 1000;
    return {
      readouts: [{ label: 'Current', value: eng(i / 1000, 'A') }, { label: 'Thermal voltage', value: eng(8.617333e-5 * (p.temp + 273.15), 'V') }, { label: 'Dynamic resistance', value: i > 1e-9 ? eng((p.n * 8.617333e-5 * (p.temp + 273.15)) / (i / 1000), 'Ω') : 'Very high' }],
      chart: { xLabel: 'Voltage (V)', yLabel: 'Current (mA)', series: [{ key: 'i', label: 'I', color: GOLD }], data: range(0, p.v > 0.3 ? p.v + 0.02 : 0.32, 120).map((x) => ({ x, i: diodeCurrent(x, p) * 1000 })), marker: { x: p.v, y: i, label: 'Now', series: 'i' } },
      row: { v: p.v, i, temp: p.temp },
      status: i > 200 ? warn('This current would destroy a small signal diode. A series resistor is essential.') : ok('Within a safe range for a small diode.'),
    };
  },
  analyse: (rows) => count(rows, () => ['Plot ln(I) against V for one temperature. The slope is 1/(n VT), so you can recover n from your own data.']),
};

function rectify(p: Row, c: Record<string, string>) {
  const full = c.type === 'full', cap = c.cap === 'on' ? p.c : 0, T = 1 / p.f, steps = 400, dt = T / steps;
  const periods = Math.min(300, Math.max(4, Math.ceil((5 * p.r * cap) / T) + 3));
  const out: { x: number; vin: number; vo: number }[] = [];
  let vo = 0;
  for (let k = 0; k <= periods * steps; k++) {
    const vin = p.vp * Math.sin((2 * Math.PI * k) / steps);
    const feed = Math.max(0, full ? Math.abs(vin) - 1.4 : vin - 0.7);
    vo = cap ? Math.max(feed, vo * Math.exp(-dt / (p.r * cap))) : feed;
    if (k >= (periods - 2) * steps) out.push({ x: (k - (periods - 2) * steps) * dt * 1000, vin, vo });
  }
  const values = out.slice(1).map((d) => d.vo);
  return { out, mean: values.reduce((s, v) => s + v, 0) / values.length, ripple: Math.max(...values) - Math.min(...values) };
}
const rectifier: Experiment = {
  id: 'rectifier', title: 'Rectification and smoothing', field: 'Electronics', aim: 'Compare half-wave and bridge rectifiers and see how a reservoir capacitor reduces ripple.',
  theory: ['A half-wave rectifier passes one half of the cycle and loses one diode drop. A bridge passes both halves and loses two.', 'With a large capacitor the ripple is roughly I/(fC) for half wave and I/(2fC) for full wave.'],
  apparatus: ['AC source', 'One diode or a bridge', 'Load resistor', 'Smoothing capacitor', 'Oscilloscope'],
  procedure: ['With no capacitor, record the average output for half wave and bridge.', 'Fit the capacitor and record the ripple for three capacitor values.', 'Change the load and see what happens to the ripple.'],
  params: [P('vp', 'Peak input', 'V', 2, 30, 0.5, 12), P('f', 'Frequency', 'Hz', 25, 400, 5, 50), P('r', 'Load R', 'Ω', 100, 10000, 10, 1000, true), P('c', 'Capacitor C', 'F', 1e-6, 4.7e-3, 1e-6, 4.7e-4, true)],
  choices: [choice('type', 'Rectifier', [['half', 'Half wave'], ['full', 'Full-wave bridge']]), choice('cap', 'Smoothing capacitor', [['off', 'Removed'], ['on', 'Fitted']])],
  columns: [C('c', 'C', 'µF', 1), C('r', 'R', 'Ω', 0), C('mean', 'Vdc', 'V'), C('ripple', 'Ripple', 'V')],
  run: (p, c) => {
    const m = rectify(p, c);
    return {
      readouts: [{ label: 'Average output', value: eng(m.mean, 'V') }, { label: 'Ripple (peak to peak)', value: eng(m.ripple, 'V') }, { label: 'Load current', value: eng(m.mean / p.r, 'A') }],
      chart: { xLabel: 'Time (ms)', yLabel: 'Voltage (V)', series: [{ key: 'vin', label: 'Input', color: BLUE }, { key: 'vo', label: 'Output', color: GOLD }], data: m.out.filter((_, i) => i % 4 === 0) },
      row: { c: c.cap === 'on' ? p.c * 1e6 : 0, r: p.r, mean: m.mean, ripple: m.ripple },
      status: c.cap === 'on' && m.ripple > 0.1 * m.mean ? warn('Ripple is above 10 % of the output. Try a larger capacitor.') : ok('Diode drops of 0.7 V each are included.'),
    };
  },
  analyse: (rows) => count(rows, (r) => { const best = r.reduce((a, b) => (b.ripple < a.ripple ? b : a)); return [`Lowest ripple in your table: ${best.ripple.toFixed(3)} V with C = ${best.c.toFixed(1)} µF and R = ${best.r} Ω.`]; }),
};

/* both filters are read the same way: gain and phase against frequency */
function bode(f: number, f0: number, at: (f: number) => { db: number; ph: number }, note: string, extra: { label: string; value: string }): RunResult {
  const now = at(f);
  return {
    readouts: [{ label: 'Cutoff frequency', value: eng(f0, 'Hz') }, { label: 'Gain', value: `${now.db.toFixed(2)} dB` }, { label: 'Phase', value: `${now.ph.toFixed(1)}°` }, extra],
    chart: { xLabel: 'Frequency (Hz)', xLog: true, yLabel: 'Gain (dB)', yRightLabel: 'Phase (°)', series: [{ key: 'db', label: 'Gain', color: GOLD }, { key: 'ph', label: 'Phase', color: GREEN, axis: 'right' }], data: range(f0 / 100, f0 * 100, 161, true).map((x) => ({ x, ...at(x) })), marker: { x: f, y: now.db, label: 'Now', series: 'db' } },
    row: { f, db: now.db, ph: now.ph },
    status: ok(note),
  };
}
const spread = (rows: Row[]) => count(rows, (r) => [`You measured from ${eng(Math.min(...r.map((x) => x.f)), 'Hz')} to ${eng(Math.max(...r.map((x) => x.f)), 'Hz')}. Take readings a decade either side of cutoff to show the roll-off.`]);
const bodeColumns = [C('f', 'f', 'Hz', 1), C('db', 'Gain', 'dB', 2), C('ph', 'Phase', '°', 1)];

const filters: Experiment = {
  id: 'filters', title: 'RC low-pass and high-pass filters', field: 'Signals', aim: 'Measure the frequency response of a first-order filter and locate the −3 dB point.',
  theory: ['Cutoff fc = 1/(2πRC), where the gain is −3 dB and the phase is 45° in size.', 'Beyond cutoff a first-order filter falls at 20 dB per decade.'],
  apparatus: ['Signal generator', 'Resistor', 'Capacitor', 'Two-channel oscilloscope'],
  procedure: ['Record the gain at fc/10, fc and 10 fc.', 'Add readings in between.', 'Swap to the high-pass arrangement and repeat.'],
  params: [P('r', 'Resistance R', 'Ω', 100, 1e6, 100, 1600, true), P('c', 'Capacitance C', 'F', 1e-10, 1e-4, 1e-10, 1e-7, true), P('f', 'Input frequency', 'Hz', 1, 1e6, 1, 1000, true)],
  choices: [choice('type', 'Arrangement', [['low', 'Low-pass'], ['high', 'High-pass']])],
  columns: bodeColumns,
  run: (p, c) => {
    const f0 = 1 / (2 * Math.PI * p.r * p.c);
    const at = (f: number) => { const x = f / f0, high = c.type === 'high'; return { db: 20 * Math.log10((high ? x : 1) / Math.hypot(1, x)), ph: (high ? 90 : 0) - (Math.atan(x) * 180) / Math.PI }; };
    return bode(p.f, f0, at, (c.type === 'high' ? p.f / f0 > 10 : p.f / f0 < 0.1) ? 'You are in the pass band.' : 'Watch how quickly the gain changes here.', { label: 'f / fc', value: (p.f / f0).toFixed(2) });
  },
  analyse: spread,
};

const sallen: Experiment = {
  id: 'sallen-key', title: 'Sallen–Key active low-pass', field: 'Signals', aim: 'Study a second-order active filter and how amplifier gain sets its Q.',
  theory: ['With equal resistors and capacitors, f0 = 1/(2πRC) and Q = 1/(3 − K), where K is the amplifier gain.', 'K = 1.586 gives the flat Butterworth response. As K approaches 3 the circuit peaks sharply and then oscillates.'],
  apparatus: ['Op-amp', 'Two equal resistors and capacitors', 'Gain-setting resistors', 'Signal generator', 'Oscilloscope'],
  procedure: ['Set K = 1.586 and record the gain around f0.', 'Raise K to 2.5 and repeat.', 'Compare the peak and the roll-off.'],
  params: [P('r', 'Resistance R', 'Ω', 1000, 1e5, 100, 10000, true), P('c', 'Capacitance C', 'F', 1e-9, 1e-6, 1e-9, 1e-8, true), P('k', 'Amplifier gain K', '', 1, 2.9, 0.001, 1.586), P('f', 'Input frequency', 'Hz', 1, 1e6, 1, 1000, true)],
  columns: bodeColumns,
  run: (p) => {
    const f0 = 1 / (2 * Math.PI * p.r * p.c);
    const at = (f: number) => { const x = f / f0, re = 1 - x * x, im = (3 - p.k) * x; return { db: 20 * Math.log10(p.k / Math.hypot(re, im)), ph: (-Math.atan2(im, re) * 180) / Math.PI }; };
    return bode(p.f, f0, at, 'The slope beyond cutoff is 40 dB per decade.', { label: 'Q factor', value: (1 / (3 - p.k)).toFixed(3) });
  },
  analyse: spread,
};

const GATES: Record<string, (a: number, b: number) => number> = {
  AND: (a, b) => a & b, OR: (a, b) => a | b, NAND: (a, b) => 1 - (a & b), NOR: (a, b) => 1 - (a | b), XOR: (a, b) => a ^ b, XNOR: (a, b) => 1 - (a ^ b),
};
const logic: Experiment = {
  id: 'logic', title: 'Logic gate truth tables', field: 'Digital', aim: 'Verify the truth table of the two-input logic gates.',
  theory: ['A gate output depends only on its present inputs.', 'NAND and NOR are universal: any logic function can be built from either one.'],
  apparatus: ['Logic trainer', 'Gate ICs', 'Two input switches', 'Output LED'],
  procedure: ['Choose a gate.', 'Record all four input combinations.', 'Repeat for another gate and compare.'],
  params: [P('a', 'Input A', '', 0, 1, 1, 0), P('b', 'Input B', '', 0, 1, 1, 0)],
  choices: [choice('gate', 'Gate', Object.keys(GATES).map((g) => [g, g] as [string, string]))],
  columns: [C('a', 'A', '', 0), C('b', 'B', '', 0), C('y', 'Y', '', 0)],
  run: (p, c) => {
    const a = Math.round(p.a), b = Math.round(p.b), y = GATES[c.gate](a, b);
    const data = [[0, 0], [0, 1], [1, 0], [1, 1]].flatMap(([i, j], k) => [k, k + 0.999].map((x) => ({ x, a: i + 3, b: j + 1.5, y: GATES[c.gate](i, j) })));
    return {
      readouts: [{ label: 'A', value: String(a) }, { label: 'B', value: String(b) }, { label: `${c.gate} output`, value: String(y) }],
      chart: { xLabel: 'Input state', yLabel: 'Timing (Y bottom, B middle, A top)', series: [{ key: 'a', label: 'A', color: BLUE }, { key: 'b', label: 'B', color: GREEN }, { key: 'y', label: 'Y', color: GOLD }], data },
      row: { a, b, y },
      status: ok(y ? 'LED on.' : 'LED off.'),
    };
  },
  analyse: (rows) => { const seen = new Set(rows.map((r) => `${r.a}${r.b}`)).size; return [seen === 4 ? 'All four input combinations are recorded. The truth table is complete.' : `${seen} of 4 input combinations recorded.`]; },
};

export const LIBRARY_LABS: Experiment[] = [rc, rl, rlc, diode, rectifier, filters, sallen, logic];

/* Oscilloscope: what the screen shows and what the reading means (restores the old Instruments page) */
const scope: Experiment = {
  id: 'scope', title: 'Oscilloscope measurements', field: 'Instruments', aim: 'Read amplitude, period and frequency from a scope screen, and see how the volts/div and time/div settings change what you see.',
  theory: ['Peak-to-peak voltage = vertical divisions × volts/div. Period = horizontal divisions per cycle × time/div. Frequency = 1/period.', 'For a sine wave, Vrms = Vp/√2. A multimeter on AC reads Vrms, not the peak.'],
  apparatus: ['Function generator', 'Oscilloscope with probe', 'Multimeter'],
  procedure: ['Set the amplitude and frequency, then choose volts/div so the wave fills most of the screen.', 'Count divisions for height and for one cycle, and record Vpp, period and frequency.', 'Change time/div and see how many cycles fit on the screen.'],
  params: [P('vp', 'Peak voltage', 'V', 0.1, 20, 0.1, 3), P('f', 'Frequency', 'Hz', 10, 1e5, 1, 1000, true), P('off', 'DC offset', 'V', -5, 5, 0.1, 0), P('vdiv', 'Volts / div', 'V', 0.05, 10, 0.05, 1, true), P('tdiv', 'Time / div', 's', 1e-5, 0.1, 1e-5, 5e-4, true)],
  columns: [C('f', 'f', 'Hz', 1), C('vpp', 'Vpp', 'V'), C('vrms', 'Vrms', 'V')],
  run: (p) => {
    const T = 1 / p.f, span = 10 * p.tdiv, vpp = 2 * p.vp, vrms = Math.sqrt((p.vp * p.vp) / 2 + p.off * p.off);
    const data = range(0, span, 400).map((t) => ({ x: t * 1000, v: p.off + p.vp * Math.sin(2 * Math.PI * p.f * t) }));
    const clipped = p.off + p.vp > 4 * p.vdiv || p.off - p.vp < -4 * p.vdiv;
    return {
      readouts: [{ label: 'Peak to peak', value: eng(vpp, 'V') }, { label: 'Height on screen', value: `${(vpp / p.vdiv).toFixed(2)} div` }, { label: 'Period', value: eng(T, 's') }, { label: 'Cycles on screen', value: (span / T).toFixed(1) }, { label: 'RMS (AC + DC)', value: eng(vrms, 'V') }],
      chart: { xLabel: 'Time (ms)', yLabel: 'Voltage (V)', series: [{ key: 'v', label: 'Signal', color: GOLD }], data },
      row: { f: p.f, vpp, vrms },
      status: clipped ? warn('The wave runs off the 8-division screen. Raise volts/div.') : span / T < 1 ? warn('Less than one cycle is visible. Raise time/div to read the period.') : ok('The trace is readable.'),
    };
  },
  analyse: (rows) => count(rows, (r) => [`Highest frequency recorded: ${eng(Math.max(...r.map((x) => x.f)), 'Hz')}. Check that period × frequency is 1 for each reading.`]),
};
LIBRARY_LABS.push(scope);
