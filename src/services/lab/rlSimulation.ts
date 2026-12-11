export type RLDataPoint = { x: number; y1: number; y2: number };

export type RLParameters = {
  vs?: number;
  r?: number;
  l?: number;
  mode?: 'energizing' | 'de-energizing';
  i0?: number;
};

export type RLResult = {
  title: string;
  xLabel: string;
  yLabel: string;
  y2Label: string;
  data: RLDataPoint[];
  summary: Record<string, string>;
  explanations: string[];
};

/** Series RL step response. Current is positive in the energizing direction. */
export function simulateRL(params: RLParameters): RLResult {
  const vs = params.vs ?? 10;
  const r = params.r ?? 1000;
  const l = params.l ?? 0.01;
  const mode = params.mode ?? 'energizing';
  const i0 = params.i0 ?? (mode === 'de-energizing' ? vs / r : 0);
  const invalid = ![vs, r, l, i0].every(Number.isFinite) || r <= 0 || l <= 0;

  if (invalid) {
    return {
      title: 'RL Simulation — Invalid Parameters',
      xLabel: 'Time', yLabel: 'Current', y2Label: 'Inductor Voltage',
      data: [], summary: { Status: 'Invalid parameters', Resistance: 'Must be positive', Inductance: 'Must be positive' },
      explanations: ['Enter finite voltage and initial-current values, with positive resistance and inductance.'],
    };
  }

  const tau = l / r;
  const totalTime = 5 * tau;
  if (!Number.isFinite(tau) || !Number.isFinite(totalTime) || tau <= 0) {
    return {
      title: 'RL Simulation — Invalid Time Constant',
      xLabel: 'Time', yLabel: 'Current', y2Label: 'Inductor Voltage',
      data: [], summary: { Status: 'Time constant outside numerical range' },
      explanations: ['The selected component values produce an unsupported time constant.'],
    };
  }

  const targetCurrent = mode === 'energizing' ? vs / r : 0;
  const steps = 120;
  const data = Array.from({ length: steps + 1 }, (_, index) => {
    const t = totalTime * index / steps;
    const decay = Math.exp(-t / tau);
    const current = targetCurrent + (i0 - targetCurrent) * decay;
    const inductorVoltage = mode === 'energizing'
      ? (vs - r * i0) * decay
      : -r * i0 * decay;
    return { x: Number((t * 1000).toFixed(5)), y1: Number((current * 1000).toFixed(7)), y2: Number(inductorVoltage.toFixed(7)) };
  });

  const finalCurrent = targetCurrent;
  const initialVoltage = mode === 'energizing' ? vs - r * i0 : -r * i0;
  return {
    title: `RL Circuit ${mode === 'energizing' ? 'Energizing' : 'De-energizing'} Transient`,
    xLabel: 'Time', yLabel: 'Current', y2Label: 'Inductor Voltage', data,
    summary: {
      'Time Constant (τ)': `${(tau * 1000).toPrecision(4)} ms`,
      'Resistance (R)': `${r} Ω`,
      'Inductance (L)': `${(l * 1000).toPrecision(4)} mH`,
      'Initial Current': `${(i0 * 1000).toPrecision(4)} mA`,
      'Final Current': `${(finalCurrent * 1000).toPrecision(4)} mA`,
      'Initial Inductor Voltage': `${initialVoltage.toPrecision(4)} V`,
      'Settling Time (5τ)': `${(5 * tau * 1000).toPrecision(4)} ms`,
    },
    explanations: [
      'The RL time constant is τ = L / R.',
      mode === 'energizing'
        ? 'During energizing, inductor current rises exponentially toward Vs / R while the inductor voltage decays toward zero.'
        : 'During de-energizing, inductor current decays exponentially toward zero; the inductor voltage reverses polarity to oppose the change in current.',
      'At one time constant, the response has completed approximately 63.2% of its total change.',
      'At five time constants, the response is approximately 99.3% complete.',
    ],
  };
}
