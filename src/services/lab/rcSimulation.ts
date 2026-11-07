
export type SimulationDataPoint = {
  x: number;
  y1: number;
  y2: number;
};

export type SimulationResult = {
  title: string;
  xLabel: string;
  yLabel: string;
  y2Label: string;
  data: SimulationDataPoint[];
  summary: Record<string, string>;
  explanations: string[];
};

export type RCParameters = {
  vs?: number;
  r?: number;
  c?: number;
  mode?: 'charging' | 'discharging';
  v0?: number;
};

export function simulateRC(params: RCParameters): SimulationResult {
  const vs = params.vs ?? 10;
  const r = params.r ?? 1000;
  const c = params.c ?? 0.000001;
  const mode = params.mode ?? 'charging';

  // Charging defaults to an initially uncharged capacitor.
  // Discharging defaults to a capacitor initially charged to Vs.
  const v0 =
    params.v0 ?? (mode === 'discharging' ? vs : 0);

  const invalid =
    !Number.isFinite(vs) ||
    !Number.isFinite(r) ||
    !Number.isFinite(c) ||
    !Number.isFinite(v0) ||
    r <= 0 ||
    c <= 0;

  if (invalid) {
    return {
      title: 'RC Simulation — Invalid Parameters',
      xLabel: 'Time',
      yLabel: 'Capacitor Voltage',
      y2Label: 'Current',
      data: [],
      summary: {
        Status: 'Invalid parameters',
        Resistance: 'Must be greater than zero',
        Capacitance: 'Must be greater than zero',
      },
      explanations: [
        'Enter finite voltage values and positive resistance and capacitance values.',
        'The simulation has not run because its parameters are invalid.',
      ],
    };
  }

  const tau = r * c;
  const totalTime = 5 * tau;
  const steps = 100;
  const dt = totalTime / steps;

  if (!Number.isFinite(tau) || !Number.isFinite(totalTime)) {
    return {
      title: 'RC Simulation — Invalid Time Constant',
      xLabel: 'Time',
      yLabel: 'Capacitor Voltage',
      y2Label: 'Current',
      data: [],
      summary: {
        Status: 'Time constant overflow',
      },
      explanations: [
        'The selected component values produce a time constant outside the supported numerical range.',
      ],
    };
  }

  const data: SimulationDataPoint[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const exponential = Math.exp(-t / tau);

    let vc: number;
    let ic: number;

    if (mode === 'charging') {
      // Capacitor voltage approaches the supply voltage.
      vc = vs + (v0 - vs) * exponential;

      // Positive current means charging in this convention.
      ic = ((vs - v0) / r) * exponential;
    } else {
      // Capacitor voltage decays from its initial value.
      vc = v0 * exponential;

      // Negative current indicates discharging.
      ic = -(v0 / r) * exponential;
    }

    data.push({
      x: Number((t * 1000).toFixed(4)),
      y1: Number(vc.toFixed(6)),
      y2: Number((ic * 1000).toFixed(6)),
    });
  }

  const peakCurrent =
    mode === 'charging'
      ? Math.abs((vs - v0) / r)
      : Math.abs(v0 / r);

  const explanations =
    mode === 'charging'
      ? [
          `Time constant τ = R × C = ${(tau * 1000).toFixed(3)} ms.`,
          `Initial capacitor voltage = ${v0.toFixed(3)} V.`,
          `At 1τ, the capacitor has completed approximately 63.2% of its voltage change.`,
          `At 5τ, approximately 99.3% of the voltage change is complete.`,
          `Initial charging current = ${((vs - v0) / r * 1000).toFixed(3)} mA.`,
        ]
      : [
          `Time constant τ = R × C = ${(tau * 1000).toFixed(3)} ms.`,
          `Initial capacitor voltage = ${v0.toFixed(3)} V.`,
          `At 1τ, approximately 36.8% of the initial capacitor voltage remains.`,
          `At 5τ, approximately 0.67% of the initial voltage remains.`,
          `Initial discharge current = ${(-v0 / r * 1000).toFixed(3)} mA.`,
        ];

  return {
    title: `RC Circuit ${mode === 'charging' ? 'Charging' : 'Discharging'} Transient`,
    xLabel: 'Time',
    yLabel: 'Capacitor Voltage',
    y2Label: 'Current',

    data,

    summary: {
      'Time Constant (τ)': `${(tau * 1000).toFixed(3)} ms`,
      'Resistance (R)': `${r} Ω`,
      'Capacitance (C)': `${(c * 1e6).toFixed(3)} µF`,
      'Initial Capacitor Voltage': `${v0.toFixed(3)} V`,
      'Supply Voltage': `${vs.toFixed(3)} V`,
      'Peak Current': `${(peakCurrent * 1000).toFixed(3)} mA`,
      'Settling Time (5τ)': `${(5 * tau * 1000).toFixed(3)} ms`,
    },

    explanations,
  };
}
