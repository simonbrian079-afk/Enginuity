import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AudioWaveform, CircuitBoard, Gauge, RadioTower, SlidersHorizontal, Waves, GitBranch, Binary } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { UniversalGraph } from './UniversalGraph';
import { LogicCircuitBuilder } from './LogicCircuitBuilder';
import { CircuitSchematic } from './CircuitSchematic';
import { exportLabReport, type ExperimentReportDetails } from '../../lib/graphUtils';
import type { TableGraphConfig } from '../../types/lab';

type Module = 'overview' | 'rc' | 'rl' | 'rlc' | 'diode' | 'rectifier' | 'filters' | 'instruments' | 'sallen-key' | 'logic';
type Row = { id: string; x: number; [key: string]: string | number };

const makeConfig = (title: string, xLabel: string, xUnit: string, yLabel: string, yUnit: string, rows: Row[], label: string): TableGraphConfig => ({
  title, xLabel, xUnit, xScale: 'linear', yLeftLabel: yLabel, yLeftUnit: yUnit,
  series: [{ id: 'value', label, unit: yUnit, color: '#D8AD58', yAxis: 'left', style: 'solid' }],
  rows,
});

export const AdvancedLab: React.FC = () => {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [module, setModule] = useState<Module>('overview');
  const benchRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (module !== 'overview') benchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [module]);
  const [search, setSearch] = useState('');
  const [vs, setVs] = useState(12);
  const [resistance, setResistance] = useState(100);
  const [inductance, setInductance] = useState(0.01);
  const [capacitance, setCapacitance] = useState(100e-6);
  const [frequency, setFrequency] = useState(50);
  const [smoothing, setSmoothing] = useState(true);
  const [diodeIs, setDiodeIs] = useState(1);
  const [ideality, setIdeality] = useState(1.8);
  const [temperature, setTemperature] = useState(25);
  const [waveform, setWaveform] = useState<'sine' | 'square' | 'triangle'>('sine');
  const [instrumentMode, setInstrumentMode] = useState<'scope' | 'multimeter' | 'voltmeter' | 'ammeter'>('scope');
  const [rectifier, setRectifier] = useState<'half' | 'full'>('full');
  const [filter, setFilter] = useState<'low' | 'high'>('low');
  const [amplifierGain, setAmplifierGain] = useState(1.5);
  const [logicGate, setLogicGate] = useState<'AND' | 'OR' | 'NAND' | 'NOR' | 'XOR' | 'XNOR'>('AND');
  const [transientMode, setTransientMode] = useState<'charge' | 'discharge'>('charge');
  const [measured, setMeasured] = useState('');
  const [theoretical, setTheoretical] = useState(0);
  const [reportDetails, setReportDetails] = useState<ExperimentReportDetails>({ objective: '', apparatus: '', methodology: '', observations: '', conclusion: '' });

  const result = useMemo(() => {
    if (module === 'rc') {
      const tau = resistance * capacitance;
      const duration = Math.max(5 * tau, 1e-6);
      const rows: Row[] = Array.from({ length: 501 }, (_, index) => {
        const time = duration * index / 500;
        const decay = Math.exp(-time / tau);
        const capacitorVoltage = transientMode === 'charge' ? vs * (1 - decay) : vs * decay;
        const current = transientMode === 'charge' ? (vs / resistance) * decay : -(vs / resistance) * decay;
        return { id: `rc-${index}`, x: time * 1000, capacitor: capacitorVoltage, current: current * 1000 };
      });
      return {
        config: {
          title: `RC transient · capacitor ${transientMode} response`,
          xLabel: 'Time', xUnit: 'ms', xScale: 'linear' as const,
          yLeftLabel: 'Capacitor voltage', yLeftUnit: 'V', yRightLabel: 'Circuit current', yRightUnit: 'mA',
          series: [
            { id: 'capacitor', label: 'Capacitor voltage', unit: 'V', color: '#D8AD58', yAxis: 'left' as const, style: 'solid' as const },
            { id: 'current', label: 'Circuit current', unit: 'mA', color: '#8FA6C4', yAxis: 'right' as const, style: 'solid' as const },
          ], rows,
        },
        metrics: [
          ['Time constant τ', `${(tau * 1000).toFixed(3)} ms`],
          ['Final voltage', `${(transientMode === 'charge' ? vs : 0).toFixed(3)} V`],
          ['Initial current', `${(vs / resistance * 1000).toFixed(3)} mA`],
          ['Resistance', `${resistance} Ω`],
          ['Capacitance', `${(capacitance * 1e6).toFixed(2)} µF`],
          ['Transient mode', transientMode === 'charge' ? 'Charging' : 'Discharging'],
        ],
        theory: transientMode === 'charge'
          ? 'For an initially uncharged capacitor, vC(t) = Vs(1 − e^(−t/RC)) and i(t) = (Vs/R)e^(−t/RC). At one time constant the capacitor reaches approximately 63.2% of its final voltage.'
          : 'For a capacitor initially charged to Vs and then discharged through R, vC(t) = Vs e^(−t/RC). The discharge current magnitude decays with the same time constant τ = RC.',
      };
    }
    if (module === 'rl') {
      const tau = inductance / resistance;
      const duration = Math.max(5 * tau, 1e-6);
      const rows: Row[] = Array.from({ length: 501 }, (_, index) => {
        const time = duration * index / 500;
        const decay = Math.exp(-time / tau);
        const current = transientMode === 'charge' ? (vs / resistance) * (1 - decay) : (vs / resistance) * decay;
        const inductorVoltage = transientMode === 'charge' ? vs * decay : -vs * decay;
        return { id: `rl-${index}`, x: time * 1000, current: current * 1000, inductor: inductorVoltage };
      });
      return {
        config: {
          title: `RL transient · inductor ${transientMode} response`,
          xLabel: 'Time', xUnit: 'ms', xScale: 'linear' as const,
          yLeftLabel: 'Inductor voltage', yLeftUnit: 'V', yRightLabel: 'Circuit current', yRightUnit: 'mA',
          series: [
            { id: 'inductor', label: 'Inductor voltage', unit: 'V', color: '#D8AD58', yAxis: 'left' as const, style: 'solid' as const },
            { id: 'current', label: 'Circuit current', unit: 'mA', color: '#8FA6C4', yAxis: 'right' as const, style: 'solid' as const },
          ], rows,
        },
        metrics: [
          ['Time constant τ', `${(tau * 1000).toFixed(3)} ms`],
          ['Steady-state current', `${(vs / resistance).toFixed(3)} A`],
          ['Initial current', `${(transientMode === 'charge' ? 0 : vs / resistance).toFixed(3)} A`],
          ['Resistance', `${resistance} Ω`],
          ['Inductance', `${(inductance * 1000).toFixed(2)} mH`],
          ['Transient mode', transientMode === 'charge' ? 'Energising' : 'Current decay'],
        ],
        theory: transientMode === 'charge'
          ? 'For an RL step response, i(t) = (Vs/R)(1 − e^(−tR/L)) and vL(t) = Vs e^(−tR/L). The inductor voltage decays as current approaches its steady-state value.'
          : 'For an ideal RL decay after the source is removed, i(t) = I0 e^(−tR/L). The inductor voltage reverses polarity as the stored magnetic energy is released through the resistance.',
      };
    }
    if (module === 'rlc') {
      const omega0 = 1 / Math.sqrt(inductance * capacitance);
      const alpha = resistance / (2 * inductance);
      const discriminant = alpha * alpha - omega0 * omega0;
      const underdamped = discriminant < -1e-9 * omega0 * omega0;
      const overdamped = discriminant > 1e-9 * omega0 * omega0;
      const wd = underdamped ? Math.sqrt(-discriminant) : 0;
      const root = overdamped ? Math.sqrt(discriminant) : 0;
      const r1 = overdamped ? -alpha + root : 0;
      const r2 = overdamped ? -alpha - root : 0;
      const slowRate = overdamped ? Math.abs(r1) : alpha;
      const duration = Math.min(0.2, Math.max(1e-6, underdamped ? Math.max(6 / Math.max(alpha, 1e-9), 10 * 2 * Math.PI / wd) : 6 / Math.max(slowRate, 1e-9)));
      const count = 1000;
      const rows: Row[] = Array.from({ length: count + 1 }, (_, index) => {
        const time = duration * index / count;
        const decay = Math.exp(-alpha * time);
        let capacitorVoltage: number;
        let current: number;
        if (underdamped) {
          capacitorVoltage = vs * (1 - decay * (Math.cos(wd * time) + (alpha / wd) * Math.sin(wd * time)));
          current = vs * capacitance * omega0 * omega0 / wd * decay * Math.sin(wd * time);
        } else if (overdamped) {
          capacitorVoltage = vs * (1 + (r2 * Math.exp(r1 * time) - r1 * Math.exp(r2 * time)) / (r1 - r2));
          current = vs * capacitance * omega0 * omega0 * (Math.exp(r1 * time) - Math.exp(r2 * time)) / (r1 - r2);
        } else {
          capacitorVoltage = vs * (1 - decay * (1 + alpha * time));
          current = vs * capacitance * alpha * alpha * time * decay;
        }
        return { id: `rlc-${index}`, x: time * 1000, current: current * 1000, capacitor: capacitorVoltage };
      });
      return {
        config: {
          title: 'Series RLC · step response', xLabel: 'Time', xUnit: 'ms', xScale: 'linear' as const,
          yLeftLabel: 'Response', yLeftUnit: 'V / mA',
          series: [
            { id: 'capacitor', label: 'Capacitor voltage', unit: 'V', color: '#D8AD58', yAxis: 'left' as const, style: 'solid' as const },
            { id: 'current', label: 'Circuit current', unit: 'mA', color: '#8FA6C4', yAxis: 'right' as const, style: 'solid' as const },
          ], rows,
        },
        metrics: [
          ['Natural frequency', `${(1 / (2 * Math.PI * Math.sqrt(inductance * capacitance))).toFixed(2)} Hz`],
          ['Damping ratio', `${(resistance / 2 * Math.sqrt(capacitance / inductance)).toFixed(3)}`],
          ['Characteristic impedance', `${Math.sqrt(inductance / capacitance).toFixed(2)} Ω`],
          ['Final capacitor voltage', `${vs.toFixed(3)} V`],
          ['Damping condition', underdamped ? 'Underdamped' : overdamped ? 'Overdamped' : 'Critically damped'],
        ],
        theory: 'The series RLC step response is evaluated from the closed-form second-order characteristic equation. The damping factor α = R/(2L) is compared with the undamped natural frequency ω₀ = 1/√(LC) to select the underdamped, critically damped or overdamped response.',
      };
    }
    if (module === 'diode') {
      const rows = Array.from({ length: 211 }, (_, index) => {
        const voltage = -0.2 + index * 0.005;
        const thermalVoltage = 0.02569 * (temperature + 273.15) / 298.15;
        const exponent = Math.max(-40, Math.min(40, voltage / (ideality * thermalVoltage)));
        const current = diodeIs * 1e-12 * (Math.exp(exponent) - 1);
        return { id: `diode-${index}`, x: voltage, value: current * 1000 };
      });
      return {
        config: makeConfig('Silicon diode · I–V characteristic', 'Diode voltage', 'V', 'Diode current', 'mA', rows, 'Diode current'),
        metrics: [['Forward drop reference', '≈ 0.7 V'], ['Model', 'Shockley equation'], ['Saturation current', `${diodeIs.toFixed(2)} pA`], ['Ideality factor', ideality.toFixed(2)], ['Junction temperature', `${temperature.toFixed(0)} °C`]],
        theory: 'The idealized Shockley model estimates junction current from diode voltage. Real devices differ due to series resistance, temperature and device-specific parameters.',
      };
    }
    if (module === 'rectifier') {
      const peak = vs * Math.SQRT2;
      let capacitorVoltage = 0;
      let previousTime = 0;
      const rows = Array.from({ length: 501 }, (_, index) => {
        const time = index / 500 / frequency * (rectifier === 'full' ? 2 : 1);
        const raw = peak * Math.sin(2 * Math.PI * frequency * time);
        const rectified = Math.max(0, (rectifier === 'full' ? Math.abs(raw) : raw) - (rectifier === 'full' ? 1.4 : 0.7));
        const dt = index === 0 ? 0 : time - previousTime;
        previousTime = time;
        const discharged = capacitorVoltage * Math.exp(-dt / (resistance * capacitance));
        const output = smoothing ? Math.max(rectified, discharged) : rectified;
        capacitorVoltage = output;
        return { id: `rect-${index}`, x: time * 1000, value: output };
      });
      const average = rows.reduce((sum, row) => sum + Number(row.value), 0) / rows.length;
      const outputValues = rows.map(row => Number(row.value));
      const ripple = Math.max(...outputValues) - Math.min(...outputValues);
      return {
        config: makeConfig(`${rectifier === 'full' ? 'Full-wave' : 'Half-wave'} rectifier · output waveform`, 'Time', 'ms', 'Output voltage', 'V', rows, 'Rectified output'),
        metrics: [['Input RMS', `${vs.toFixed(2)} V`], ['Input peak', `${peak.toFixed(2)} V`], ['Diode drop model', rectifier === 'full' ? '1.4 V path' : '0.7 V path'], ['Smoothing', smoothing ? 'Capacitor enabled' : 'Disabled'], ['Window mean', `${average.toFixed(2)} V`], ['Ripple (p-p)', `${ripple.toFixed(2)} V`]],
        theory: smoothing ? 'The rectifier uses a constant diode-drop model. The reservoir capacitor charges near waveform peaks and discharges through the load between peaks, producing an approximate ripple response.' : 'The waveform models a bridge or single-diode rectifier with a constant forward-drop approximation and no smoothing capacitor.',
      };
    }
    if (module === 'filters') {
      const cutoff = 1 / (2 * Math.PI * resistance * capacitance);
      const rows = Array.from({ length: 240 }, (_, index) => {
        const f = 10 ** (1 + index / 239 * 5);
        const ratio = f / cutoff;
        const gain = filter === 'low' ? 1 / Math.sqrt(1 + ratio ** 2) : ratio / Math.sqrt(1 + ratio ** 2);
        const phase = filter === 'low'
          ? -Math.atan(ratio) * 180 / Math.PI
          : 90 - Math.atan(ratio) * 180 / Math.PI;
        return {
          id: `filter-${index}`,
          x: f,
          magnitude: 20 * Math.log10(Math.max(gain, 1e-8)),
          phase,
        };
      });
      return {
        config: {
          title: `RC ${filter === 'low' ? 'low-pass' : 'high-pass'} · Bode response`,
          xLabel: 'Frequency', xUnit: 'Hz', xScale: 'logarithmic' as const,
          yLeftLabel: 'Magnitude', yLeftUnit: 'dB',
          yRightLabel: 'Phase', yRightUnit: '°',
          series: [
            { id: 'magnitude', label: 'Magnitude', unit: 'dB', color: '#D8AD58', yAxis: 'left' as const, style: 'solid' as const },
            { id: 'phase', label: 'Phase', unit: '°', color: '#8FA6C4', yAxis: 'right' as const, style: 'solid' as const },
          ],
          rows,
        },
        metrics: [
          ['Cutoff frequency', `${cutoff.toFixed(2)} Hz`],
          ['Resistance', `${resistance} Ω`],
          ['Capacitance', `${(capacitance * 1e6).toFixed(2)} µF`],
          ['Magnitude at cutoff', '−3.01 dB'],
          ['Phase at cutoff', filter === 'low' ? '−45°' : '+45°'],
        ],
        theory: 'The first-order RC Bode response is evaluated over a logarithmic frequency sweep. The cutoff frequency is fc = 1/(2πRC). Both magnitude and phase are plotted: a low-pass stage approaches −90° phase at high frequency, while a high-pass stage approaches +90° at low frequency and 0° at high frequency.',
      };
    }
    if (module === 'sallen-key') {
      const cutoff = 1 / (2 * Math.PI * resistance * capacitance);
      const q = 1 / (3 - amplifierGain);
      const rows = Array.from({ length: 260 }, (_, index) => {
        const f = 10 ** (1 + index / 259 * 5);
        const ratio = f / cutoff;
        const denominator = Math.sqrt((1 - ratio * ratio) ** 2 + (ratio / q) ** 2);
        const gain = amplifierGain / denominator;
        const phase = -Math.atan2(ratio / q, 1 - ratio * ratio) * 180 / Math.PI;
        return { id: `sallen-${index}`, x: f, magnitude: 20 * Math.log10(Math.max(gain, 1e-12)), phase };
      });
      return {
        config: {
          title: 'Sallen–Key · second-order active low-pass response',
          xLabel: 'Frequency', xUnit: 'Hz', xScale: 'logarithmic' as const,
          yLeftLabel: 'Magnitude', yLeftUnit: 'dB', yRightLabel: 'Phase', yRightUnit: '°',
          series: [
            { id: 'magnitude', label: 'Magnitude', unit: 'dB', color: '#D8AD58', yAxis: 'left' as const, style: 'solid' as const },
            { id: 'phase', label: 'Phase', unit: '°', color: '#8FA6C4', yAxis: 'right' as const, style: 'solid' as const },
          ], rows,
        },
        metrics: [
          ['Topology', 'Equal-component Sallen–Key low-pass'],
          ['Natural frequency', `${cutoff.toFixed(2)} Hz`],
          ['Amplifier gain K', amplifierGain.toFixed(2)],
          ['Quality factor Q', q.toFixed(3)],
          ['Stability', amplifierGain < 3 ? 'Stable ideal model' : 'Marginal / unstable'],
        ],
        theory: 'This ideal equal-R, equal-C Sallen–Key low-pass model uses ω₀ = 1/RC and Q = 1/(3−K), where K is the non-inverting amplifier gain. The model excludes op-amp bandwidth, slew-rate and component-tolerance effects. Keep K below 3 for a stable ideal response.',
      };
    }
    if (module === 'logic') {
      const truth = (a: number, b: number) => {
        const and = a === 1 && b === 1;
        const or = a === 1 || b === 1;
        switch (logicGate) {
          case 'AND': return Number(and);
          case 'OR': return Number(or);
          case 'NAND': return Number(!and);
          case 'NOR': return Number(!or);
          case 'XOR': return Number(a !== b);
          case 'XNOR': return Number(a === b);
        }
      };
      const combinations = [[0, 0], [0, 1], [1, 0], [1, 1]];
      const rows = combinations.map(([a, b], index) => ({ id: `logic-${index}`, x: index, value: truth(a, b) }));
      const truthTable = combinations.map(([a, b]) => `${a}${b} → ${truth(a, b)}`).join('   ·   ');
      return {
        config: makeConfig(`${logicGate} gate · truth-table output`, 'Input combination index', '', 'Logic level', '', rows, 'Output Y'),
        metrics: [['Logic function', logicGate], ['Input combinations', '4'], ['Truth table (AB → Y)', truthTable], ['Logic HIGH', '1'], ['Logic LOW', '0']],
        theory: `A two-input ${logicGate} gate is evaluated for all four binary input combinations. The graph maps each input combination index to its output logic level. This is a Boolean truth-table model, not a transistor-level timing or propagation-delay simulation.`,
      };
    }
    const rows = Array.from({ length: 401 }, (_, index) => {
      const time = index / 400 / frequency * 4;
      const angle = 2 * Math.PI * frequency * time;
      const sine = Math.sin(angle);
      const normalized = waveform === 'square' ? Math.sign(sine) : waveform === 'triangle' ? 2 / Math.PI * Math.asin(sine) : sine;
      return { id: `scope-${index}`, x: time * 1000, value: vs * normalized };
    });
    const rms = vs * (waveform === 'square' ? 1 : waveform === 'triangle' ? 1 / Math.sqrt(3) : 1 / Math.sqrt(2));
    return {
      config: makeConfig('Oscilloscope · live reference signal', 'Time', 'ms', 'Voltage', 'V', rows, 'Channel A'),
      metrics: [['Waveform', waveform.charAt(0).toUpperCase() + waveform.slice(1)], ['Frequency', `${frequency} Hz`], ['AC voltage RMS', `${rms.toFixed(2)} V`], ['DC voltage', '0.00 V'], ['Peak-to-peak', `${(2 * vs).toFixed(2)} V`], ['Load current RMS', `${(rms / resistance * 1000).toFixed(3)} mA`], ['Load resistance', `${resistance} Ω`]],
      theory: 'The scope displays a generated reference signal. RMS, peak and peak-to-peak readings are calculated from the selected sine, square or triangle waveform; this is a software instrument model, not a physical hardware connection.',
    };
  }, [module, vs, resistance, inductance, capacitance, frequency, rectifier, filter, smoothing, diodeIs, ideality, temperature, waveform, amplifierGain, logicGate, transientMode]);

  const downloadReport = () => exportLabReport(result.config, result.metrics, result.theory, reportDetails);

  const modules: { id: Module; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Library', icon: <GitBranch size={15} /> },
    { id: 'rc', label: 'RC transient', icon: <CircuitBoard size={15} /> },
    { id: 'rl', label: 'RL transient', icon: <Activity size={15} /> },
    { id: 'rlc', label: 'RLC transient', icon: <CircuitBoard size={15} /> },
    { id: 'diode', label: 'Diode I–V', icon: <Activity size={15} /> },
    { id: 'rectifier', label: 'Rectifiers', icon: <RadioTower size={15} /> },
    { id: 'filters', label: 'Filters', icon: <Waves size={15} /> },
    { id: 'instruments', label: 'Instruments', icon: <Gauge size={15} /> },
    { id: 'sallen-key', label: 'Sallen–Key', icon: <Waves size={15} /> },
    { id: 'logic', label: 'Logic gates', icon: <Binary size={15} /> },
  ];
  const catalog: { id: string; title: string; description: string; keywords: string; module?: Module; supported: boolean }[] = [
    { id: 'rc', title: 'RC charge / discharge', description: 'Capacitor charging and exponential decay with voltage and current traces.', keywords: 'resistor capacitor charge discharge decay time constant transient', module: 'rc', supported: true },
    { id: 'rl', title: 'RL energising / current decay', description: 'Inductor current rise and natural decay with induced-voltage response.', keywords: 'resistor inductor energising current decay transient time constant', module: 'rl', supported: true },
    { id: 'rlc', title: 'Series RLC response', description: 'Second-order transient response with damping classification.', keywords: 'resistor inductor capacitor resonance transient', module: 'rlc', supported: true },
    { id: 'diode', title: 'Diode I–V characteristic', description: 'Shockley junction model with temperature and ideality controls.', keywords: 'semiconductor diode iv shockley', module: 'diode', supported: true },
    { id: 'rectifier', title: 'Half / full-wave rectifier', description: 'Rectified waveform with optional reservoir-capacitor smoothing.', keywords: 'power electronics bridge rectifier ac dc', module: 'rectifier', supported: true },
    { id: 'filters', title: 'RC filter response', description: 'First-order low-pass and high-pass Bode response.', keywords: 'signal processing bode cutoff frequency', module: 'filters', supported: true },
    { id: 'sallen-key', title: 'Sallen–Key active low-pass', description: 'Second-order equal-component active filter with adjustable amplifier gain.', keywords: 'sallen key op amp active low pass second order butterworth', module: 'sallen-key', supported: true },
    { id: 'logic', title: 'Two-input digital logic gates', description: 'AND, OR, NAND, NOR, XOR and XNOR truth-table simulation.', keywords: 'logic nand nor xor xnor binary truth table', module: 'logic', supported: true },
    { id: 'instruments', title: 'Virtual instruments', description: 'Software oscilloscope and electrical meter reference models.', keywords: 'oscilloscope multimeter voltmeter ammeter', module: 'instruments', supported: true },
    { id: 'logic-sequential', title: 'Sequential logic systems', description: 'Adders, flip-flops, registers and counters are not yet simulated.', keywords: 'adder flip flop register counter sequential', supported: false },
    { id: 'bjt', title: 'BJT amplifier', description: 'Bias point, small-signal gain and frequency response.', keywords: 'transistor common emitter common collector amplifier', supported: false },
    { id: 'converter', title: 'DC–DC converter', description: 'Buck, boost and buck–boost switching-converter models.', keywords: 'buck boost converter power electronics pwm', supported: false },
    { id: 'three-phase', title: 'Three-phase rectifier', description: 'Six-pulse conversion and ripple analysis.', keywords: 'three phase six pulse power systems', supported: false },
  ];
  const filteredCatalog = catalog.filter(item => `${item.title} ${item.description} ${item.keywords}`.toLowerCase().includes(search.trim().toLowerCase()));

  const panel = dark ? 'bg-[#111a23]' : 'bg-white';
  const line = dark ? 'border-white/10' : 'border-slate-200';
  const label = dark ? 'text-slate-400' : 'text-slate-600';
  const input = `w-full accent-amber-400 ${dark ? 'bg-transparent' : 'bg-slate-100'}`;

  const control = (name: string, value: number, setter: (value: number) => void, min: number, max: number, step: number, unit: string) => (
    <label className="block space-y-2">
      <span className={`flex justify-between text-xs ${label}`}><span>{name}</span><strong className={dark ? 'text-slate-100' : 'text-slate-900'}>{Number(value.toPrecision(4))} {unit}</strong></span>
      <input className={input} type="range" min={min} max={max} step={step} value={value} onChange={event => setter(Number(event.target.value))} />
    </label>
  );

  return (
    <div className="eng-lab-advanced space-y-6">
      <section className={`rounded-2xl border p-5 space-y-4 ${panel} ${line}`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-amber-400">Simulation library</p><h2 className="mt-1 text-base font-semibold">Find an engineering model</h2><p className={`mt-1 text-xs ${label}`}>Search by circuit, device, system or experiment. Only models marked available can be run today.</p></div>
          <span className="text-[10px] text-slate-500">{filteredCatalog.length} matching models</span>
        </div>
        <input aria-label="Search simulation models" value={search} onChange={event => setSearch(event.target.value)} placeholder="Try “Sallen–Key”, “NAND gate”, “rectifier”…" className={`w-full rounded-xl border px-4 py-3 text-sm outline-none focus:border-amber-400 ${dark ? 'bg-[#0b1219] border-white/10 text-white placeholder:text-slate-600' : 'bg-slate-50 border-slate-200 text-slate-900'}`} />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {filteredCatalog.map(item => <button key={item.id} type="button" aria-pressed={item.module === module} disabled={!item.supported} onClick={() => item.module && setModule(item.module)} className={`eng-lab-model-card rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed ${item.module === module ? 'eng-lab-model-card-active border-amber-400/70 bg-amber-400/10' : dark ? 'border-white/10 hover:border-white/20' : 'border-slate-200 hover:border-amber-300'} ${!item.supported ? 'opacity-75' : ''}`}><span className="flex items-center justify-between gap-2"><strong className="text-xs font-semibold">{item.title}</strong><span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-wide ${item.supported ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-500/10 text-slate-500'}`}>{item.supported ? 'Available' : 'Planned'}</span></span><span className={`mt-2 block text-[11px] leading-relaxed ${label}`}>{item.description}</span></button>)}
          {!filteredCatalog.length && <p className={`col-span-full py-5 text-center text-xs ${label}`}>No matching model in the current library. Try a different term or browse the planned model families.</p>}
        </div>
      </section>
      <div className={`eng-lab-module-nav flex flex-wrap gap-1 border-b ${line} pb-3`}>
        {modules.map(item => <button key={item.id} type="button" aria-pressed={module === item.id} onClick={() => setModule(item.id)} className={`eng-lab-module-button inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${module === item.id ? 'eng-lab-module-active bg-amber-500/15 text-amber-400' : dark ? 'text-slate-500 hover:text-slate-200' : 'text-slate-500 hover:text-slate-900'}`}>{item.icon}{item.label}</button>)}
      </div>
      <div ref={benchRef} className="eng-lab-active-bench">

      {module === 'overview' ? (
        <section className={`rounded-2xl border p-8 text-center ${panel} ${line}`}>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-400/10 text-amber-400"><CircuitBoard size={22} /></div>
          <h3 className="mt-4 text-base font-semibold">Your simulation bench is ready</h3>
          <p className={`mx-auto mt-2 max-w-xl text-xs leading-relaxed ${label}`}>Search the model library above and select an available circuit, device, filter or logic model. Each selection opens its own adjustable controls, computed response, measurements and report tools.</p>
          <p className="mt-4 text-[10px] uppercase tracking-[.15em] text-amber-400">Choose a model to begin</p>
        </section>
      ) : module !== 'instruments' ? (
        <div className="grid grid-cols-1 xl:grid-cols-[270px_minmax(0,1fr)] gap-5">
          <section className={`rounded-2xl p-5 space-y-5 ${panel}`}>
            <div className="flex items-center gap-2 text-sm font-semibold"><SlidersHorizontal size={16} className="text-amber-400" /> Bench controls</div>
            {(module === 'rc' || module === 'rl' || module === 'rlc' || module === 'rectifier') && control('Source / initial voltage', vs, setVs, 1, 48, 0.5, 'V')}
            {(module === 'rc' || module === 'rl' || module === 'rlc' || module === 'filters' || module === 'sallen-key') && control('Resistance', resistance, setResistance, 10, 2000, 10, 'Ω')}
            {(module === 'rc' || module === 'rlc' || module === 'filters' || module === 'sallen-key') && control('Capacitance', capacitance * 1e6, value => setCapacitance(value / 1e6), 1, 1000, 1, 'µF')}
            {(module === 'rl' || module === 'rlc') && control('Inductance', inductance * 1000, value => setInductance(value / 1000), 1, 500, 1, 'mH')}
            {(module === 'rc' || module === 'rl') && <div className="space-y-2"><span className={`text-xs ${label}`}>Transient condition</span><div className="flex gap-2">{(['charge', 'discharge'] as const).map(value => <button key={value} type="button" onClick={() => setTransientMode(value)} className={`flex-1 rounded-lg py-2 text-xs capitalize ${transientMode === value ? 'bg-amber-500/15 text-amber-400' : dark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>{value === 'charge' ? (module === 'rc' ? 'Charging' : 'Energising') : (module === 'rc' ? 'Discharging' : 'Current decay')}</button>)}</div></div>}
            {module === 'sallen-key' && control('Amplifier gain K', amplifierGain, setAmplifierGain, 1, 2.9, 0.05, 'V/V')}
            {module === 'logic' && <div className="space-y-2"><span className={`text-xs ${label}`}>Boolean gate function</span><div className="grid grid-cols-3 gap-2">{(['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'] as const).map(gate => <button key={gate} type="button" onClick={() => setLogicGate(gate)} className={`rounded-lg py-2 text-xs font-semibold ${logicGate === gate ? 'bg-amber-500/15 text-amber-400' : dark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>{gate}</button>)}</div></div>}
            {module === 'diode' && <>{control('Saturation current', diodeIs, setDiodeIs, 0.1, 20, 0.1, 'pA')}{control('Ideality factor', ideality, setIdeality, 1, 2.5, 0.05, '')}{control('Junction temperature', temperature, setTemperature, 0, 100, 1, '°C')}</>}
            {module === 'rectifier' && control('Frequency', frequency, setFrequency, module === 'rectifier' ? 20 : 10, module === 'rectifier' ? 100 : 20000, module === 'rectifier' ? 1 : 10, 'Hz')}
            {module === 'rectifier' && control('Load resistance', resistance, setResistance, 100, 10000, 100, 'Ω')}
            {module === 'rectifier' && <>
              {control('Smoothing capacitance', capacitance * 1e6, value => setCapacitance(value / 1e6), 10, 2200, 10, 'µF')}
              <label className={`flex items-center justify-between text-xs ${label}`}><span>Reservoir capacitor</span><input type="checkbox" checked={smoothing} onChange={event => setSmoothing(event.target.checked)} className="accent-amber-400" /></label>
            </>}
            {module === 'rectifier' && <div className="space-y-2"><span className={`text-xs ${label}`}>Rectifier topology</span><div className="flex gap-2">{(['half', 'full'] as const).map(value => <button key={value} onClick={() => setRectifier(value)} className={`flex-1 rounded-lg py-2 text-xs ${rectifier === value ? 'bg-amber-500/15 text-amber-400' : dark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>{value === 'half' ? 'Half-wave' : 'Full-wave'}</button>)}</div></div>}
            {module === 'filters' && <div className="space-y-2"><span className={`text-xs ${label}`}>Filter response</span><div className="flex gap-2">{(['low', 'high'] as const).map(value => <button key={value} onClick={() => setFilter(value)} className={`flex-1 rounded-lg py-2 text-xs ${filter === value ? 'bg-amber-500/15 text-amber-400' : dark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>{value === 'low' ? 'Low-pass' : 'High-pass'}</button>)}</div></div>}
            <p className="text-[11px] leading-relaxed text-slate-500">Adjust the controls to recalculate the model and refresh the plotted response.</p>
          </section>
          <div className="space-y-4 min-w-0">
            {module === 'logic' ? <LogicCircuitBuilder dark={dark} /> : <><CircuitSchematic kind={module as 'sallen-key' | 'filters' | 'rc' | 'rl' | 'rlc' | 'rectifier'} dark={dark} resistance={resistance} capacitance={capacitance} inductance={inductance} gain={amplifierGain} frequency={frequency} /><UniversalGraph config={result.config} /></>}
            <section className={`rounded-2xl p-5 ${panel}`}>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {result.metrics.map(([name, value]) => <div key={name}><p className="text-[10px] uppercase tracking-wider text-slate-500">{name}</p><p className={`mt-1 text-sm font-semibold ${dark ? 'text-slate-100' : 'text-slate-900'}`}>{value}</p></div>)}
              </div>
              <p className={`mt-4 pt-4 border-t ${line} text-xs leading-relaxed ${label}`}>{result.theory}</p>
            </section>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[270px_minmax(0,1fr)] gap-5">
          <section className={`rounded-2xl p-5 space-y-5 ${panel}`}>
            <div className="flex items-center gap-2 text-sm font-semibold"><AudioWaveform size={16} className="text-amber-400" /> Instrument setup</div>
            {control('Signal peak', vs, setVs, 1, 48, 0.5, 'V')}
            {control('Signal frequency', frequency, setFrequency, 10, 20000, 10, 'Hz')}
            {control('Load resistance', resistance, setResistance, 100, 10000, 100, 'Ω')}
            <div className="space-y-2"><span className={`text-xs ${label}`}>Signal shape</span><div className="flex gap-2">{(['sine', 'square', 'triangle'] as const).map(shape => <button key={shape} type="button" onClick={() => setWaveform(shape)} className={`flex-1 rounded-lg py-2 text-xs capitalize ${waveform === shape ? 'bg-amber-500/15 text-amber-400' : dark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>{shape}</button>)}</div></div>
            <p className="text-[11px] text-slate-500">Software reference source · selectable waveform</p>
          </section>
          <div className="space-y-4">
            {instrumentMode === 'scope' && <UniversalGraph config={result.config} />}
            <section className={`rounded-2xl p-5 ${panel}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><div className="flex items-center gap-2 text-sm font-semibold"><Gauge size={16} className="text-amber-400" /> Virtual instruments</div><div className="flex flex-wrap gap-1">{(['scope', 'multimeter', 'voltmeter', 'ammeter'] as const).map(mode => <button key={mode} type="button" onClick={() => setInstrumentMode(mode)} className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold capitalize ${instrumentMode === mode ? 'bg-amber-500/15 text-amber-400' : dark ? 'text-slate-500 hover:text-slate-200' : 'text-slate-500 hover:text-slate-900'}`}>{mode === 'scope' ? 'Oscilloscope' : mode}</button>)}</div></div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">{result.metrics.filter(([name]) => instrumentMode === 'multimeter' || instrumentMode === 'scope' || (instrumentMode === 'voltmeter' && /voltage|peak|rms/i.test(name)) || (instrumentMode === 'ammeter' && /current|resistance/i.test(name))).map(([name, value]) => <div key={name}><p className="text-[10px] uppercase tracking-wider text-slate-500">{name}</p><p className={`mt-1 text-sm font-semibold ${dark ? 'text-slate-100' : 'text-slate-900'}`}>{value}</p></div>)}</div>
              <p className={`mt-4 text-xs leading-relaxed ${label}`}>{result.theory}</p>
            </section>
          </div>
        </div>
      )}
      </div>

      {module !== 'overview' && <>
      <section className={`rounded-2xl border p-5 space-y-4 ${panel} ${line}`}>
        <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-amber-400">Report composition</p><h3 className="mt-1 text-sm font-semibold">Experiment context</h3><p className={`mt-1 text-[11px] ${label}`}>Add the details that make this a complete experiment report. Empty fields are clearly marked as not supplied in the export.</p></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {([
            ['objective', 'Objective', 'What is this experiment intended to investigate?'],
            ['apparatus', 'Apparatus / parameters', 'List equipment, component values and model assumptions.'],
            ['methodology', 'Methodology', 'Describe the procedure or simulation approach.'],
            ['observations', 'Observations', 'Record notable readings, trends or behaviour.'],
            ['conclusion', 'Conclusion', 'Summarise what the results demonstrate.'],
          ] as const).map(([key, title, placeholder]) => <label key={key} className={`block space-y-1.5 text-xs ${label}`}>{title}<textarea value={reportDetails[key]} onChange={event => setReportDetails(current => ({ ...current, [key]: event.target.value }))} rows={key === 'methodology' || key === 'observations' ? 3 : 2} placeholder={placeholder} className={`w-full resize-y rounded-lg border px-3 py-2.5 text-xs outline-none focus:border-amber-400 ${dark ? 'bg-[#0b1219] border-white/10 text-slate-100 placeholder:text-slate-600' : 'bg-slate-50 border-slate-200 text-slate-900'}`} /></label>)}
        </div>
        <div className={`flex justify-end border-t pt-3 ${line}`}><button type="button" onClick={downloadReport} className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-bold text-[#17130b] hover:bg-amber-300 transition-colors">Complete experiment report</button></div>
      </section>

      <section className={`rounded-2xl p-5 ${panel}`}>
        <div className="flex items-center gap-2 text-sm font-semibold mb-3"><Activity size={16} className="text-amber-400" /> Theory versus measured value</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <label className="space-y-1 text-xs text-slate-500">Theoretical reference<input type="number" value={theoretical} onChange={event => setTheoretical(Number(event.target.value))} className={`block w-full rounded-lg px-3 py-2 mt-1 ${dark ? 'bg-white/5 text-white' : 'bg-slate-50 text-slate-900'}`} /></label>
          <label className="space-y-1 text-xs text-slate-500">Measured bench value<input type="number" value={measured} onChange={event => setMeasured(event.target.value)} className={`block w-full rounded-lg px-3 py-2 mt-1 ${dark ? 'bg-white/5 text-white' : 'bg-slate-50 text-slate-900'}`} /></label>
          <div><p className="text-xs text-slate-500">Percentage deviation</p><p className="text-lg font-semibold text-amber-400">{theoretical !== 0 && measured.trim() && Number.isFinite(Number(measured)) ? `${(Math.abs((Number(measured) - theoretical) / theoretical) * 100).toFixed(3)}%` : '—'}</p></div>
        </div>
        <p className="mt-3 text-[11px] text-slate-500">Enter a measured bench value to compare it with a theoretical reference. No simulated value is presented as a physical measurement.</p>
      </section>
      </>}
    </div>
  );
};
