interface RCParameters {
  vs?: number;
  r?: number;
  c?: number;
  mode?: 'charging' | 'discharging';
}

export function generateRCExplanation(params: RCParameters): string[] {
  const { vs = 10, r = 1000, c = 0.000001, mode = 'charging' } = params;
  const tau = r * c;
  const tauMs = (tau * 1000).toFixed(2);

  if (mode === 'charging') {
    return [
      `Voltage source (${vs}V) charges a ${(c * 1e6).toFixed(2)}µF capacitor through a ${r}Ω resistor.`,
      `The time constant τ = R × C = ${tauMs} ms dictates charging speed.`,
      `Voltage response follows V(t) = Vs × (1 - e^(-t/τ)).`,
      `Initial current is maximum at ${((vs / r) * 1000).toFixed(2)} mA and decays exponentially.`,
    ];
  }

  return [
    `Capacitor discharges initial voltage (${vs}V) through ${r}Ω resistance.`,
    `Voltage decay follows V(t) = V0 × e^(-t/τ).`,
    `Charge depletes to 37% at t = τ (${tauMs} ms).`,
  ];
}