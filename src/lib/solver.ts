import type { CircuitModel } from './circuitModel';
import type { SolveResult, GraphData } from './supabase';

function rcGraph(R: number, C: number, V0: number, type: 'charging' | 'discharging'): GraphData {
  const tau = R * C;
  const tMax = 5 * tau;
  const steps = 80;
  const data = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * tMax;
    const value = type === 'charging'
      ? V0 * (1 - Math.exp(-t / tau))
      : V0 * Math.exp(-t / tau);
    return { t: parseFloat(t.toFixed(6)), value: parseFloat(value.toFixed(4)) };
  });
  return {
    type: 'rc_charging',
    label: type === 'charging' ? 'RC Charging Curve' : 'RC Discharging Curve',
    data,
    xLabel: 'Time (s)',
    yLabel: 'Voltage (V)',
    unit: 'V',
  };
}

function fmtNum(n: number, _digits = 4): string {
  if (Math.abs(n) >= 1e6) return n.toExponential(2);
  if (Math.abs(n) < 0.001) return n.toExponential(2);
  if (Number.isInteger(n) || Math.abs(n - Math.round(n)) < 1e-9) return Math.round(n).toString();
  const s = n.toPrecision(4);
  return parseFloat(s).toString();
}

function subNum(n: number, unit?: string): string {
  const s = fmtNum(n);
  return unit ? `${s} ${unit}` : s;
}

function greekSub(name: string): string {
  return name;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  ENGINEERING THEORY EXPLAINER
// ═══════════════════════════════════════════════════════════════════════════════

function solveTheory(query: string): SolveResult {
  const t = query.toLowerCase();

  // ── Circuit Theory ────────────────────────────────────────────────────────
  if (t.includes("ohm's law") || (t.includes('what is ohm') && !t.includes('ohmic'))) {
    return {
      answer: "Ohm's Law states that the current through a conductor is directly proportional to the voltage across it and inversely proportional to the resistance between them.",
      interpretation: 'Foundational relationship in electrical circuits',
      formula: 'V = I × R',
      steps: [
        'Ohm\'s Law, discovered by Georg Ohm in 1827, is the foundational equation of circuit analysis.',
        '',
        'It expresses a linear relationship between three electrical quantities: voltage V (the potential difference in volts), current I (the flow of charge in amperes), and resistance R (the opposition to current in ohms).',
        '',
        'The relationship can be rearranged depending on which quantity is unknown:',
        '  V = I × R      (voltage from current and resistance)',
        '  I = V / R      (current from voltage and resistance)',
        '  R = V / I      (resistance from voltage and current)',
        '',
        'For example, a 12V battery connected across a 4Ω resistor produces a current of I = 12V / 4Ω = 3A.',
        '',
        'Ohm\'s Law applies only to ohmic materials, where resistance stays constant regardless of voltage or current. Non-ohmic devices such as diodes and transistors do not follow this linear relationship, and analysing them requires different techniques.',
      ],
      insight: 'Ohm\'s Law lets us find any one electrical quantity when the other two are known. Every circuit analysis technique — Kirchhoff\'s laws, nodal and mesh analysis, Thevenin\'s theorem — ultimately rests on this single relationship.',
      circuit_type: 'Circuit Theory',
    };
  }

  if (t.includes('kirchhoff')) {
    return {
      answer: "Kirchhoff's Laws are two fundamental principles governing current and voltage in electrical circuits: the Current Law (KCL) and the Voltage Law (KVL).",
      interpretation: 'Circuit analysis laws based on conservation principles',
      formula: 'KCL: ΣI_in = ΣI_out    |    KVL: ΣV = 0 around any closed loop',
      steps: [
        'Kirchhoff\'s Laws, formulated by Gustav Kirchhoff in 1845, are derived from conservation laws:',
        '',
        'Kirchhoff\'s Current Law (KCL) — Conservation of Charge:',
        '  The algebraic sum of currents entering any node equals zero.',
        '  Equivalently: the sum of currents entering equals the sum leaving.',
        '  ΣI_in = ΣI_out    or    ΣI = 0 (with sign convention)',
        '',
        'Kirchhoff\'s Voltage Law (KVL) — Conservation of Energy:',
        '  The algebraic sum of all voltages around any closed loop equals zero.',
        '  The total voltage rise equals the total voltage drop.',
        '  ΣV = 0 around any closed path',
        '',
        'Example of KCL: At a node with 5A entering and three branches leaving,',
        '  I₁ + I₂ + I₃ = 5A (currents divide)',
        '',
        'Example of KVL: In a series circuit with 12V source and two resistors,',
        '  12V - V_R1 - V_R2 = 0 → V_R1 + V_R2 = 12V',
        '',
        'These laws enable nodal analysis and mesh analysis for any circuit topology.',
      ],
      insight: 'KCL and KVL apply to all circuits, regardless of component types or configuration. Combined with Ohm\'s Law, they provide a complete framework for circuit analysis.',
      circuit_type: 'Circuit Theory',
    };
  }

  if (t.includes('capacitor')) {
    return {
      answer: 'A capacitor is a passive electronic component that stores electrical energy in an electric field between two conductive plates separated by an insulating dielectric material.',
      interpretation: 'Energy storage component in electrical circuits',
      formula: 'C = Q / V      |      E = ½CV²      |      I = C(dV/dt)',
      steps: [
        'A capacitor consists of two conductive plates separated by an insulating dielectric.',
        'When voltage is applied, charge accumulates on the plates, creating an electric field.',
        '',
        'Key capacitance formula:',
        '  C = Q / V    where:',
        '    C = capacitance (farads, F)',
        '    Q = stored charge (coulombs, C)',
        '    V = voltage across plates (volts, V)',
        '',
        'Energy stored:',
        '  E = ½CV² = ½Q²/C',
        '',
        'Current-voltage relationship:',
        '  I = C(dV/dt)   — current is proportional to rate of voltage change',
        '',
        'Capacitors block DC (steady state) but pass AC signals.',
        'In DC circuits: at steady state, I = 0 (capacitor is open circuit).',
        'In AC circuits: capacitive reactance Xc = 1/(2πfC).',
        '',
        'Example: A 100µF capacitor charged to 5V stores:',
        '  E = ½ × 100×10⁻⁶ × 5² = 1.25 mJ',
        '',
        'Applications: filtering, timing circuits, power smoothing, coupling/decoupling.',
      ],
      insight: 'Capacitors are essential in timing (RC circuits), filtering (block DC, pass AC), energy storage, and power supply smoothing. Their behavior differs fundamentally in DC versus AC circuits.',
      circuit_type: 'Circuit Theory',
    };
  }

  if (t.includes('inductor')) {
    return {
      answer: 'An inductor is a passive electronic component that stores electrical energy in a magnetic field created by current flowing through a coil of wire.',
      interpretation: 'Magnetic energy storage component',
      formula: 'L = NΦ/I      |      E = ½LI²      |      V = L(dI/dt)',
      steps: [
        'An inductor is typically a coil of wire that creates a magnetic field when current flows.',
        'The magnetic field stores energy and opposes changes in current.',
        '',
        'Key inductance formula:',
        '  L = NΦ/I    where:',
        '    L = inductance (henries, H)',
        '    N = number of turns',
        '    Φ = magnetic flux (webers, Wb)',
        '    I = current (amperes, A)',
        '',
        'Energy stored:',
        '  E = ½LI²',
        '',
        'Voltage-current relationship:',
        '  V = L(dI/dt)   — voltage is proportional to rate of current change',
        '',
        'Inductors resist changes in current (opposite of capacitors which resist voltage changes).',
        'In DC circuits: at steady state, V = 0 (inductor is short circuit).',
        'In AC circuits: inductive reactance XL = 2πfL.',
        '',
        'Example: A 10mH inductor with 2A current stores:',
        '  E = ½ × 0.01 × 2² = 20 mJ',
        '',
        'Applications: filters, transformers, energy storage in switch-mode supplies, motors.',
      ],
      insight: 'Inductors are the dual of capacitors: they resist current changes whereas capacitors resist voltage changes. Together they form resonant circuits (LC circuits) and are fundamental in power electronics.',
      circuit_type: 'Circuit Theory',
    };
  }

  if (t.includes('resistor')) {
    return {
      answer: 'A resistor is a passive electronic component that opposes the flow of electric current, converting electrical energy into heat.',
      interpretation: 'Current-limiting component',
      formula: 'R = ρL/A      |      P = I²R = V²/R = VI',
      steps: [
        'A resistor limits current flow and drops voltage according to Ohm\'s Law: V = IR.',
        '',
        'Resistance depends on material and geometry:',
        '  R = ρL/A    where:',
        '    ρ = resistivity of material (Ω·m)',
        '    L = length of conductor',
        '    A = cross-sectional area',
        '',
        'Power dissipation:',
        '  P = I²R = V²/R = VI',
        '',
        'This power is converted to heat — resistors act as heating elements.',
        'The heat dissipation rating (e.g., 0.25W, 1W) must not be exceeded.',
        '',
        'Resistor configurations:',
        '  Series: R_total = R₁ + R₂ + ... (resistances add)',
        '  Parallel: 1/R_total = 1/R₁ + 1/R₂ + ... (conductances add)',
        '',
        'Example: A 1kΩ resistor with 10V across it:',
        '  Power: P = 10²/1000 = 0.1W (needs >0.125W rated resistor)',
        '',
        'Applications: current limiting, voltage division, load resistance, pull-up/pull-down.',
      ],
      insight: 'Resistors are the most fundamental passive component, providing controlled opposition to current. Their linear behavior makes them predictable in all circuit applications.',
      circuit_type: 'Circuit Theory',
    };
  }

  // ── Differential Equations ──────────────────────────────────────────────
  if (t.includes('differential equation') || t.includes('second-order')) {
    return {
      answer: 'A second-order differential equation is an equation involving a function and its second derivative, commonly arising in mechanical vibrations, electrical circuits, and control systems.',
      interpretation: 'Mathematical modeling of dynamic systems',
      formula: 'a·y\'\' + b·y\' + c·y = f(t)     (general form)',
      steps: [
        'A second-order differential equation contains a second derivative (y\'\' or d²y/dt²).',
        '',
        'Standard form:',
        '  a·y\'\' + b·y\' + c·y = f(t)',
        '',
        'where y is the unknown function, y\' is its first derivative, and y\'\' is its second derivative.',
        '',
        'For homogeneous equations (f(t) = 0), the solution is found by:',
        '1. Assume y = e^(rt) and substitute into the equation',
        '2. This yields the characteristic equation: ar² + br + c = 0',
        '3. Solve for the roots r₁ and r₂ using the quadratic formula',
        '',
        'Roots determine the solution form:',
        '• Real, distinct roots r₁, r₂: y = C₁e^(r₁t) + C₂e^(r₂t)',
        '• Repeated root r: y = (C₁ + C₂t)e^(rt)',
        '• Complex roots α ± jβ: y = e^(αt)(C₁cos(βt) + C₂sin(βt))',
        '',
        'Example: y\'\' - 5y\' + 6y = 0',
        '  Characteristic: r² - 5r + 6 = 0 → r = 2, 3',
        '  Solution: y = C₁e^(2t) + C₂e^(3t)',
        '',
        'Applications: RLC circuits (second-order transient), spring-mass-damper systems, beam deflection, control systems.',
      ],
      insight: 'Second-order equations model systems with two energy storage elements (e.g., inductor + capacitor) or two degrees of freedom (mass + spring). The characteristic equation roots reveal whether the system oscillates, decays, or diverges.',
      circuit_type: 'Differential Equations',
    };
  }

  // ── Laplace Transform ─────────────────────────────────────────────────────
  if (t.includes('laplace transform') || t.includes('laplace')) {
    return {
      answer: 'The Laplace transform converts a time-domain function into a complex frequency-domain representation, simplifying the analysis of linear time-invariant systems.',
      interpretation: 'Integral transform for system analysis',
      formula: 'L{f(t)} = F(s) = ∫₀^∞ f(t)e^(-st) dt',
      steps: [
        'The Laplace transform maps a function f(t) from the time domain to F(s) in the s-domain (complex frequency domain).',
        '',
        'Definition:',
        '  L{f(t)} = F(s) = ∫₀^∞ f(t)e^(-st) dt',
        '',
        'where s = σ + jω is a complex variable.',
        '',
        'Key transform pairs:',
        '  L{1} = 1/s                           L{t} = 1/s²',
        '  L{e^(at)} = 1/(s-a)                  L{sin(ωt)} = ω/(s² + ω²)',
        '  L{cos(ωt)} = s/(s² + ω²)             L{e^(at)·f(t)} = F(s-a)',
        '',
        'Important properties:',
        '  L{f\'(t)} = sF(s) - f(0)     (derivative becomes multiplication)',
        '  L{∫f(t)dt} = F(s)/s + ...    (integral becomes division)',
        '',
        'Example: L{e^(-2t)} = 1/(s + 2)',
        '',
        'Applications: solving differential equations algebraically, control system design, circuit analysis in s-domain, transfer function derivation.',
        '',
        'The transform turns differential equations into algebraic equations, which are solved and then transformed back using the inverse Laplace transform.',
      ],
      insight: 'The Laplace transform is essential in control systems and signals. It converts initial value problems into algebraic manipulations, making differential equations tractable. The s-domain poles and zeros directly reveal system stability and response characteristics.',
      circuit_type: 'Transforms',
    };
  }

  // ── Fourier Transform ─────────────────────────────────────────────────────
  if (t.includes('fourier')) {
    return {
      answer: 'The Fourier transform decomposes a signal into its constituent frequencies, representing any function as a sum of sinusoids of different frequencies, amplitudes, and phases.',
      interpretation: 'Frequency-domain analysis of signals',
      formula: 'F(ω) = ∫₋∞^∞ f(t)e^(-jωt) dt',
      steps: [
        'The Fourier transform expresses a time-domain signal as a combination of sinusoids.',
        '',
        'Definition:',
        '  F(ω) = ∫₋∞^∞ f(t)e^(-jωt) dt',
        '',
        'Inverse transform:',
        '  f(t) = 1/(2π) ∫₋∞^∞ F(ω)e^(jωt) dω',
        '',
        'The transform reveals the frequency content of a signal — which frequencies are present and their relative strengths.',
        '',
        'Key transform pairs:',
        '  F{cos(ω₀t)} = π[δ(ω-ω₀) + δ(ω+ω₀)]',
        '  F{sin(ω₀t)} = jπ[δ(ω+ω₀) - δ(ω-ω₀)]',
        '  F{rect(t/τ)} = τ·sinc(ωτ/2)',
        '',
        'Properties:',
        '  F{f(t)*g(t)} = F(ω)·G(ω)   (convolution → multiplication)',
        '  F{f(t-t₀)} = e^(-jωt₀)F(ω) (time shift → phase shift)',
        '',
        'Applications: signal processing, communications, image processing, audio analysis, filter design, spectral analysis.',
      ],
      insight: 'The Fourier transform is foundational in signal processing. While the Laplace transform is typically used for transient analysis and control, the Fourier transform excels in steady-state frequency analysis and signal manipulation.',
      circuit_type: 'Transforms',
    };
  }

  if (t.includes('impedance')) {
    return {
      answer: 'Impedance is the total opposition a circuit presents to alternating current, combining resistance and reactance into a complex quantity.',
      interpretation: 'AC circuit analysis parameter',
      formula: 'Z = R + jX      |      |Z| = √(R² + X²)',
      steps: [
        'Impedance generalizes resistance for AC circuits where frequency matters.',
        '',
        'Complex impedance:',
        '  Z = R + jX',
        '',
        'where:',
        '  Z = impedance (ohms, Ω)',
        '  R = resistance (real part, dissipation)',
        '  X = reactance (imaginary part, energy storage)',
        '  j = √(-1)',
        '',
        'Component impedances:',
        '  Resistor: Z_R = R            (purely real)',
        '  Capacitor: Z_C = 1/(jωC) = -j/(ωC)   (negative reactance)',
        '  Inductor: Z_L = jωL         (positive reactance)',
        '',
        'Magnitude and phase:',
        '  |Z| = √(R² + X²)      |Z| is in ohms',
        '  φ = arctan(X/R)       φ is the phase angle',
        '',
        'Example: A series RLC with R=10Ω, L=1mH, C=100µF at 1kHz:',
        '  X_L = 2π(1000)(0.001) = 6.28Ω',
        '  X_C = 1/(2π·1000·100×10⁻⁶) = 1.59Ω',
        '  X = X_L - X_C = 4.69Ω',
        '  Z = 10 + j4.69Ω',
        '',
        'Impedances combine like resistors (series add, parallel combine via reciprocal).',
      ],
      insight: 'Impedance enables Ohm\'s Law to apply in AC circuits: V = IZ. The phase angle between voltage and current determines power factor. At resonance (X_L = X_C), impedance is purely resistive.',
      circuit_type: 'AC Circuit Theory',
    };
  }

  if (t.includes('reactance')) {
    return {
      answer: 'Reactance is the opposition to alternating current due to capacitance or inductance, measured in ohms and causing a 90° phase shift between voltage and current.',
      interpretation: 'Frequency-dependent opposition to AC',
      formula: 'X_C = 1/(2πfC)      |      X_L = 2πfL',
      steps: [
        'Reactance accounts for energy storage in electric fields (capacitors) and magnetic fields (inductors).',
        '',
        'Capacitive reactance:',
        '  X_C = 1/(ωC) = 1/(2πfC)',
        '  • Decreases with frequency',
        '  • Current leads voltage by 90°',
        '  • At DC (f=0), X_C → ∞ (capacitor blocks DC)',
        '',
        'Inductive reactance:',
        '  X_L = ωL = 2πfL',
        '  • Increases with frequency',
        '  • Current lags voltage by 90°',
        '  • At DC (f=0), X_L = 0 (inductor passes DC)',
        '',
        'Net reactance in a circuit:',
        '  X = X_L - X_C',
        '',
        'At resonance (X_L = X_C):',
        '  X = 0, circuit is purely resistive',
        '  f_resonant = 1/(2π√(LC))',
        '',
        'Example: A 10µF capacitor at 60Hz:',
        '  X_C = 1/(2π·60·10×10⁻⁶) = 265Ω',
        '',
        'Example: A 100mH inductor at 50Hz:',
        '  X_L = 2π·50·0.1 = 31.4Ω',
      ],
      insight: 'Reactance is the imaginary part of impedance. Capacitors and inductors have opposite effects on phase — the current-voltage phase relationship distinguishes them from resistors.',
      circuit_type: 'AC Circuit Theory',
    };
  }

  if (t.includes('resonance')) {
    return {
      answer: 'Resonance occurs when inductive and capacitive reactances are equal, resulting in maximum energy transfer, maximum or minimum impedance, and zero net reactance.',
      interpretation: 'Condition of maximum response at specific frequency',
      formula: 'f₀ = 1/(2π√(LC))',
      steps: [
        'At resonance, the circuit exhibits special behavior due to X_L = X_C.',
        '',
        'Resonant frequency:',
        '  ω₀ = 1/√(LC)     or     f₀ = 1/(2π√(LC))',
        '',
        'Series resonance:',
        '  • Impedance is minimum (Z = R only)',
        '  • Current is maximum',
        '  • Voltage across L and C can exceed source voltage (Q factor)',
        '',
        'Parallel resonance:',
        '  • Impedance is maximum',
        '  • Current is minimum',
        '  • High impedance at resonance enables filtering',
        '',
        'Quality factor (Q):',
        '  Q = ω₀L/R = 1/(ω₀CR) = f₀/Δf',
        '  Higher Q → sharper resonance peak',
        '',
        'Example: L = 1mH, C = 100µF:',
        '  f₀ = 1/(2π√(0.001 × 100×10⁻⁶)) = 503 Hz',
        '',
        'Applications: radio tuning, filters, oscillators, impedance matching, wireless power transfer.',
      ],
      insight: 'Resonance is exploited in communication systems (selecting specific frequencies), filters (band-pass and band-stop designs), and efficient energy transfer. The Q factor determines selectivity and bandwidth.',
      circuit_type: 'AC Circuit Theory',
    };
  }

  if (t.includes('power factor')) {
    return {
      answer: 'Power factor is the ratio of real power to apparent power in an AC circuit, indicating how effectively electrical power is being converted to useful work.',
      interpretation: 'Measure of electrical efficiency in AC systems',
      formula: 'PF = P/S = cos(φ)      |      P = VI·cos(φ)',
      steps: [
        'In AC circuits, voltage and current may be out of phase, leading to three power quantities:',
        '',
        'Real Power (P) — actually consumed:',
        '  P = VI·cos(φ)     measured in watts (W)',
        '  This is useful power doing work.',
        '',
        'Reactive Power (Q) — exchanged between source and load:',
        '  Q = VI·sin(φ)     measured in VAR (volt-ampere reactive)',
        '  This is power oscillating in inductors/capacitors.',
        '',
        'Apparent Power (S) — total power:',
        '  S = VI           measured in VA (volt-ampere)',
        '  This is the geometric combination: S² = P² + Q²',
        '',
        'Power Factor:',
        '  PF = P/S = cos(φ)    ranges from -1 to 1',
        '  • PF = 1: purely resistive (optimal)',
        '  • PF < 1: reactive load present (inductive or capacitive)',
        '  • PF = 0: purely reactive (no real power)',
        '',
        'Example: A motor drawing 10A at 240V with PF = 0.8:',
        '  S = 10 × 240 = 2400 VA',
        '  P = 2400 × 0.8 = 1920 W (useful power)',
        '  Q = 2400 × sin(cos⁻¹(0.8)) = 1440 VAR',
        '',
        'Low power factor causes higher currents and energy losses. Correction involves adding capacitors to offset inductive loads.',
      ],
      insight: 'Power factor correction (adding parallel capacitance) reduces current drawn from the source, improving efficiency and avoiding utility penalties. Industrial loads typically have PF = 0.7-0.85 due to motors and transformers.',
      circuit_type: 'Power Systems',
    };
  }

  // ── General theory response ─────────────────────────────────────────────────
  return {
    answer: 'Engineering theory explains the fundamental principles and relationships that govern physical systems and their mathematical models.',
    interpretation: 'Conceptual understanding of engineering principles',
    formula: '',
    steps: [
      `Your question: "${query}"`,
      '',
      'This appears to be a conceptual question about engineering principles.',
      '',
      'Enginuity can explain:',
      '• Circuit theory: Ohm\'s Law, Kirchhoff\'s Laws, impedance, reactance',
      '• Components: resistors, capacitors, inductors, transformers',
      '• Mathematics: differential equations, Laplace/Fourier transforms',
      '• AC circuits: resonance, power factor, frequency response',
      '• Control systems: feedback, stability, transfer functions',
      '',
      'For numerical problems, provide the equation with specific values.',
      'For example: "V=12V, R=4Ω — find current"',
    ],
    insight: 'Engineering combines mathematical modeling with physical principles. Understanding theory enables solving practical problems systematically.',
    circuit_type: 'Engineering Theory',
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  ENGINEERING MATHEMATICS SOLVER
// ═══════════════════════════════════════════════════════════════════════════════

function solveMath(query: string): SolveResult {
  const t = query.toLowerCase();

  // ── Second-order linear ODEs ───────────────────────────────────────────────
  const ode2Match = t.match(/y''\s*[-+]?\s*(\d+)\s*y'\s*[-+]?\s*(\d+)\s*y\s*=\s*0/);
  if (ode2Match) {
    const a = 1;
    const b = parseFloat(ode2Match[1]);
    const c = parseFloat(ode2Match[2]);
    const disc = b * b - 4 * c;
    const s = Math.sqrt(Math.abs(disc));
    let r1 = 0, r2 = 0;
    let roots: string;
    let general: string;

    const steps: string[] = [
      `Given: y'' ${b >= 0 ? '-' : '+'} ${Math.abs(b)}y' ${c >= 0 ? '+' : '-'} ${Math.abs(c)}y = 0`,
      '',
      `This is a second-order linear homogeneous differential equation with constant coefficients.`,
      '',
      `Assume a solution of the form y = e^(rt). Substituting into the ODE:`,
      `  r²e^(rt) ${b >= 0 ? '-' : '+'} ${Math.abs(b)}re^(rt) ${c >= 0 ? '+' : '-'} ${Math.abs(c)}e^(rt) = 0`,
      `  e^(rt)[r² ${b >= 0 ? '-' : '+'} ${Math.abs(b)}r ${c >= 0 ? '+' : '-'} ${Math.abs(c)}] = 0`,
      '',
      `Since e^(rt) ≠ 0, the characteristic equation is:`,
      `  r² ${b >= 0 ? '-' : '+'} ${Math.abs(b)}r ${c >= 0 ? '+' : '-'} ${Math.abs(c)} = 0`,
      '',
      `Using the quadratic formula:`,
      `  r = [${b >= 0 ? '−' : '+'}${Math.abs(b)} ± √(${b}² − 4×1×${c})] / 2`,
      `  r = [${b >= 0 ? '−' : '+'}${Math.abs(b)} ± √(${b*b} − ${4*c})] / 2`,
      `  r = [${b >= 0 ? '−' : '+'}${Math.abs(b)} ± √${disc.toFixed(2)}] / 2`,
    ];

    if (disc > 0) {
      r1 = (-b + s) / 2;
      r2 = (-b - s) / 2;
      roots = `${fmtNum(r1)} and ${fmtNum(r2)}`;
      general = `y = C₁e^(${fmtNum(r1)}t) + C₂e^(${fmtNum(r2)}t)`;

      steps.push('');
      steps.push(`Discriminant is positive (${fmtNum(disc)} > 0), so the roots are real and distinct:`);
      steps.push(`  r₁ = ${fmtNum(r1)}`);
      steps.push(`  r₂ = ${fmtNum(r2)}`);
      steps.push('');
      steps.push(`Therefore, the general solution is:`);
      steps.push(`  y = C₁e^(${fmtNum(r1)}t) + C₂e^(${fmtNum(r2)}t)`);
      steps.push('');
      steps.push(`where C₁ and C₂ are arbitrary constants determined by initial conditions.`);
    } else if (disc === 0) {
      r1 = -b / 2;
      roots = `${fmtNum(r1)} (repeated)`;
      general = `y = (C₁ + C₂t)e^(${fmtNum(r1)}t)`;

      steps.push('');
      steps.push(`Discriminant is zero, so there is one repeated root:`);
      steps.push(`  r = ${fmtNum(r1)} (repeated)`);
      steps.push('');
      steps.push(`For repeated roots, the general solution includes a linearly independent term:`);
      steps.push(`  y = (C₁ + C₂t)e^(${fmtNum(r1)}t)`);
    } else {
      r1 = -b / 2;
      const alpha = Math.abs(r1);
      const beta = s / 2;
      roots = `${fmtNum(r1)} ± j${fmtNum(beta)}`;
      general = `y = e^(${fmtNum(r1)}t)[C₁ cos(${fmtNum(beta)}t) + C₂ sin(${fmtNum(beta)}t)]`;

      steps.push('');
      steps.push(`Discriminant is negative (${fmtNum(disc)} < 0), so the roots are complex conjugates:`);
      steps.push(`  r = ${fmtNum(r1)} ± j${fmtNum(beta)}`);
      steps.push('');
      steps.push(`Expressed as real functions using Euler's formula:`);
      steps.push(`  y = e^(${fmtNum(r1)}t)[C₁ cos(${fmtNum(beta)}t) + C₂ sin(${fmtNum(beta)}t)]`);
      steps.push('');
      steps.push(`This describes an oscillating solution with amplitude that ${r1 < 0 ? 'decays' : 'grows'} exponentially.`);
    }

    return {
      answer: general,
      interpretation: 'Second-order linear homogeneous differential equation',
      formula: '',
      steps,
      insight: disc > 0
        ? `Two distinct real roots give a solution that is a combination of two exponentials. The system response is overdamped.`
        : disc === 0
        ? `A repeated root gives a critically damped response — the fastest return to equilibrium without oscillation.`
        : `Complex conjugate roots give an oscillating solution. The real part (${fmtNum(r1)}) determines decay/growth rate; the imaginary part (${fmtNum(s/2)}) gives the angular frequency.`,
      circuit_type: 'Differential Equation',
    };
  }

  // ── First-order linear ODEs ──────────────────────────────────────────────
  const ode1Match = t.match(/y'\s*[-+]?\s*(\d+)\s*y\s*=\s*0/);
  if (ode1Match) {
    const k = parseFloat(ode1Match[1]);

    const steps: string[] = [
      `Given: y' ${k >= 0 ? '−' : '+'} ${Math.abs(k)}y = 0`,
      '',
      `This is a first-order linear homogeneous differential equation.`,
      '',
      `Rearranging: dy/dt = ${k >= 0 ? '−' : '+'}${Math.abs(k)}y`,
      '',
      `Separating variables:`,
      `  (1/y) dy = ${k >= 0 ? '−' : '+'}${Math.abs(k)} dt`,
      '',
      `Integrating both sides:`,
      `  ln|y| = ${k >= 0 ? '−' : '+'}${Math.abs(k)}t + C`,
      '',
      `Exponentiating:`,
      `  y = e^(${k >= 0 ? '−' : '+'}${Math.abs(k)}t + C) = Ce^(${k >= 0 ? '−' : '+'}${Math.abs(k)}t)`,
      '',
      `where C is the integration constant determined by the initial condition.`,
    ];

    return {
      answer: `y = Ce^(${k >= 0 ? '−' : '+'}${Math.abs(k)}t)`,
      interpretation: 'First-order linear homogeneous differential equation',
      formula: '',
      steps,
      insight: `The solution is an exponential. The constant ${k >= 0 ? '−' : '+'}${Math.abs(k)} determines the rate: ${k >= 0 ? 'decay' : 'growth'} with time constant τ = ${fmtNum(1/Math.abs(k))}.`,
      circuit_type: 'Differential Equation',
    };
  }

  // ── Laplace transforms ───────────────────────────────────────────────────
  const laplaceMatch = t.match(/laplace\s+transform\s+of\s+(?:sin|cos|t\^?\d*|e\^?[-+]?\d*t)/);
  if (laplaceMatch || t.includes('laplace transform')) {
    const sinMatch = t.match(/sin\s*\(?\s*(\d+)\s*t\s*\)?/);
    if (sinMatch) {
      const a = parseFloat(sinMatch[1]);

      const steps: string[] = [
        `Find: L{sin(${a}t)}`,
        '',
        `The Laplace transform is defined as:`,
        `  L{f(t)} = F(s) = ∫₀^∞ f(t)e^(−st) dt`,
        '',
        `For sin(${a}t), we evaluate:`,
        `  F(s) = ∫₀^∞ sin(${a}t) e^(−st) dt`,
        '',
        `Using integration by parts (or standard pairs):`,
        `  L{sin(at)} = a / (s² + a²)`,
        '',
        `Substituting a = ${a}:`,
        `  L{sin(${a}t)} = ${a} / (s² + ${a*a})`,
        '',
        `The poles are at s = ±j${a} (purely imaginary, on the stability boundary).`,
      ];

      return {
        answer: `L{sin(${a}t)} = ${a} / (s² + ${a * a})`,
        interpretation: 'Laplace transform of sine function',
        formula: 'L{sin(at)} = a / (s² + a²)',
        steps,
        insight: `The Laplace transform converts the oscillating time function sin(${a}t) into a rational function in s. The poles at s = ±j${a} indicate an undamped sinusoid at frequency ${a} rad/s.`,
        circuit_type: 'Laplace Transform',
      };
    }
    const cosMatch = t.match(/cos\s*\(?\s*(\d+)\s*t\s*\)?/);
    if (cosMatch) {
      const a = parseFloat(cosMatch[1]);

      const steps: string[] = [
        `Find: L{cos(${a}t)}`,
        '',
        `Using the standard Laplace transform pair:`,
        `  L{cos(at)} = s / (s² + a²)`,
        '',
        `Substituting a = ${a}:`,
        `  L{cos(${a}t)} = s / (s² + ${a*a})`,
        '',
        `Note: The cosine transform has an additional 's' in the numerator,`,
        `reflecting the phase relationship between sine and cosine.`,
      ];

      return {
        answer: `L{cos(${a}t)} = s / (s² + ${a * a})`,
        interpretation: 'Laplace transform of cosine function',
        formula: 'L{cos(at)} = s / (s² + a²)',
        steps,
        insight: `Cosine and sine transforms differ only in the numerator (s vs. ${a}), corresponding to their 90° phase difference in the time domain.`,
        circuit_type: 'Laplace Transform',
      };
    }
    const expMatch = t.match(/e\^?\s*\(?\s*([-+]?\d+)\s*t\s*\)?/);
    if (expMatch) {
      const a = parseFloat(expMatch[1]);

      const steps: string[] = [
        `Find: L{e^(${a}t)}`,
        '',
        `Using the standard Laplace transform pair:`,
        `  L{e^(at)} = 1 / (s - a)`,
        '',
        `Substituting a = ${a}:`,
        `  L{e^(${a}t)} = 1 / (s ${a >= 0 ? '−' : '+'} ${Math.abs(a)})`,
        '',
        `The function has a single pole at s = ${a}.`,
        a > 0
          ? `Since a > 0, this pole is in the right-half s-plane — the system is unstable.`
          : `Since a < 0, the pole is in the left-half s-plane — the system is stable (decaying exponential).`,
      ];

      return {
        answer: `L{e^(${a}t)} = 1 / (s ${a >= 0 ? '−' : '+'} ${Math.abs(a)})`,
        interpretation: 'Laplace transform of exponential function',
        formula: 'L{e^(at)} = 1 / (s - a)',
        steps,
        insight: `The pole location at s = ${a} determines behavior: ${a < 0 ? 'stable decay' : a > 0 ? 'unstable growth' : 'marginal stability'}. This is fundamental in control system analysis.`,
        circuit_type: 'Laplace Transform',
      };
    }
    return {
      answer: 'To find a Laplace transform, specify the function. For example: "Laplace transform of sin(2t)" or "Laplace transform of e^(-3t)"',
      interpretation: 'Laplace transform request',
      formula: '',
      steps: [
        'The Laplace transform converts time-domain functions to the s-domain.',
        '',
        'Common transform pairs include:',
        '  • L{1} = 1/s',
        '  • L{t} = 1/s²',
        '  • L{e^(at)} = 1/(s−a)',
        '  • L{sin(at)} = a/(s² + a²)',
        '  • L{cos(at)} = s/(s² + a²)',
      ],
      insight: 'Laplace transforms simplify differential equations into algebraic equations in the s-domain.',
      circuit_type: 'Laplace Transform',
    };
  }

  // ── Integration ────────────────────────────────────────────────────────────
  const integralMatch = t.match(/integrate?\s+(?:x\^?\d*(?:\s*\w+)?)/);
  if (integralMatch || t.includes('integrate') || t.includes('integral')) {
    const x2sin = t.match(/x²\s*sin\s*\(?\s*x\s*\)?/i);
    if (x2sin) {
      const steps: string[] = [
        `Evaluate: ∫ x² sin(x) dx`,
        '',
        `Use integration by parts: ∫u dv = uv − ∫v du.`,
        '',
        `First application:`,
        `  Let u = x²     →    du = 2x dx`,
        `  Let dv = sin(x) dx → v = −cos(x)`,
        '',
        `  ∫x² sin(x) dx = −x² cos(x) − ∫(−cos(x) · 2x dx)`,
        `               = −x² cos(x) + ∫2x cos(x) dx`,
        '',
        `Second application (on ∫2x cos(x) dx):`,
        `  Let u = 2x     →    du = 2 dx`,
        `  Let dv = cos(x) dx → v = sin(x)`,
        '',
        `  ∫2x cos(x) dx = 2x sin(x) − ∫2 sin(x) dx`,
        `               = 2x sin(x) + 2 cos(x)`,
        '',
        `Combining results:`,
        `  ∫x² sin(x) dx = −x² cos(x) + 2x sin(x) + 2 cos(x) + C`,
      ];

      return {
        answer: '∫ x² sin(x) dx = −x² cos(x) + 2x sin(x) + 2 cos(x) + C',
        interpretation: 'Integration by parts applied twice',
        formula: '∫u dv = uv − ∫v du',
        steps,
        insight: 'Each integration by parts reduces the polynomial degree by 1. For x², two applications are needed.',
        circuit_type: 'Calculus',
      };
    }
    const xPower = t.match(/x\^?(\d+)/);
    if (xPower) {
      const n = parseFloat(xPower[1]);
      const newN = n + 1;

      const steps: string[] = [
        `Evaluate: ∫ x${n > 1 ? `^${n}` : ''} dx`,
        '',
        `Apply the power rule for integration:`,
        `  ∫xⁿ dx = xⁿ⁺¹/(n+1) + C    (for n ≠ −1)`,
        '',
        `Here n = ${n}:`,
        `  ∫x${n > 1 ? `^${n}` : ''} dx = x${newN > 1 ? `^${newN}` : ''}/${newN} + C`,
        '',
        `Verification: Differentiate x${newN > 1 ? `^${newN}` : ''}/${newN} to get x${n > 1 ? `^${n}` : ''}.`,
      ];

      return {
        answer: `∫ x${n > 1 ? '^' + n : ''} dx = x${newN > 1 ? '^' + newN : ''}${newN !== 1 ? ' / ' + newN : ''} + C`,
        interpretation: 'Power rule for integration',
        formula: '∫xⁿ dx = xⁿ⁺¹/(n+1) + C',
        steps,
        insight: `The power rule is the most basic integration technique. The constant C accounts for all possible antiderivatives.`,
        circuit_type: 'Calculus',
      };
    }
    return {
      answer: 'To integrate, specify the function. For example: "Integrate x³" or "Integrate x² sin(x)"',
      interpretation: 'Integration request',
      formula: '',
      steps: [
        'Common integration techniques:',
        '',
        '• Power rule: ∫xⁿ dx = xⁿ⁺¹/(n+1)',
        '• Substitution: For composite functions',
        '• Integration by parts: ∫u dv = uv − ∫v du',
        '• Partial fractions: For rational functions',
      ],
      insight: 'Choose the technique based on the function structure.',
      circuit_type: 'Calculus',
    };
  }

  // ── General math fallback ─────────────────────────────────────────────────────
  return {
    answer: 'Provide a specific equation or expression to solve.',
    interpretation: 'Engineering mathematics problem',
    formula: '',
    steps: [
      'Engineering mathematics encompasses:',
      '',
      '• Differential equations: Write in standard form (e.g., y\'\' − 5y\' + 6y = 0)',
      '• Integration: Specify the integrand (e.g., "Integrate x³ sin(x)")',
      '• Laplace transforms: Specify the time function (e.g., "Laplace transform of sin(2t)")',
      '',
      'For conceptual questions, ask "What is..." or "Explain..."',
    ],
    insight: 'A well-formed problem includes the equation and any initial/boundary conditions.',
    circuit_type: 'Mathematics',
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  CIRCUIT SOLVER
// ═══════════════════════════════════════════════════════════════════════════════

export function solveFromModel(model: CircuitModel): SolveResult {
  // Theory domain - conceptual explanations
  if (model.circuitType === 'theory') {
    return solveTheory(model.rawQuery);
  }

  // Math domain
  if (model.circuitType === 'engineering_math') {
    return solveMath(model.rawQuery);
  }

  const comps = model.components;
  const get = (id: string) => comps.find(c => c.id === id)?.value ?? null;
  const type = model.circuitType;

  // ── Parse error handling ───────────────────────────────────────────────────
  if (model.parseError) {
    return {
      answer: model.parseError,
      interpretation: '',
      formula: '',
      steps: [],
      insight: '',
      circuit_type: 'Unknown',
    };
  }

  // ── RC Charging / Discharging ─────────────────────────────────────────────
  if (type === 'rc_charging' || type === 'rc_discharging') {
    const R = comps.find(c => c.type === 'resistor')?.value;
    const C = comps.find(c => c.type === 'capacitor')?.value;
    const V0 = model.sourceVoltage ?? 5;

    if (R !== undefined && C !== undefined) {
      const tau = R * C;
      const kind = type === 'rc_discharging' ? 'discharging' : 'charging';
      const graph = rcGraph(R, C, V0, kind);
      const vAtTau = kind === 'charging' ? V0 * 0.6321 : V0 * 0.3679;
      const Cdisplay = C < 1e-3 ? `${fmtNum(C * 1e6)} µF` : `${fmtNum(C)} F`;
      const Rdisplay = R >= 1e3 ? `${fmtNum(R / 1e3)} kΩ` : `${fmtNum(R)} Ω`;

      const steps: string[] = [
        `We are given an RC circuit with R = ${Rdisplay}, C = ${Cdisplay}, and a source voltage V₀ = ${V0} V. The resistor and capacitor are connected in series with the source, so this is a first-order transient circuit. Because the capacitor stores energy in an electric field, its voltage cannot change instantaneously, and so it ${kind === 'charging' ? 'rises' : 'falls'} exponentially toward its final value.`,
        '',
        `The speed of the transient is governed by the time constant τ, defined as:`,
        `  τ = R × C`,
        `  τ = ${fmtNum(R)} × ${fmtNum(C)} = ${fmtNum(tau)} s`,
        '',
      ];

      if (kind === 'charging') {
        steps.push(`While the capacitor charges, its voltage follows:`);
        steps.push(`  V(t) = V₀[1 − e^(−t/τ)]`);
        steps.push('');
        steps.push(`Key time points:`);
        steps.push(`  At t = τ = ${fmtNum(tau)}s: V = V₀ × 0.632 = ${fmtNum(vAtTau)} V (63.2% charged)`);
        steps.push(`  At t = 2τ: V ≈ ${fmtNum(V0 * 0.8647)} V (86.5% charged)`);
        steps.push(`  At t = 3τ: V ≈ ${fmtNum(V0 * 0.9502)} V (95.0% charged)`);
        steps.push(`  At t = 5τ: V ≈ ${fmtNum(V0 * 0.9933)} V (99.3% charged)`);
        steps.push('');
        steps.push(`After 5τ = ${fmtNum(5 * tau)}s, the capacitor is considered fully charged. Therefore, the time constant τ = ${fmtNum(tau)}s indicates the capacitor reaches approximately 63% of its final value after ${fmtNum(tau)} seconds, and the circuit settles into steady state after about ${fmtNum(5 * tau)} seconds.`);
      } else {
        steps.push(`While the capacitor discharges, its voltage follows:`);
        steps.push(`  V(t) = V₀ × e^(−t/τ)`);
        steps.push('');
        steps.push(`Key time points:`);
        steps.push(`  At t = τ = ${fmtNum(tau)}s: V = V₀ × 0.368 = ${fmtNum(vAtTau)} V (36.8% remaining)`);
        steps.push(`  At t = 2τ: V ≈ ${fmtNum(V0 * 0.1353)} V (13.5% remaining)`);
        steps.push(`  At t = 5τ: V ≈ ${fmtNum(V0 * 0.0067)} V (0.7% remaining)`);
        steps.push('');
        steps.push(`After 5τ = ${fmtNum(5 * tau)}s, the capacitor is considered fully discharged. Therefore, the time constant τ = ${fmtNum(tau)}s indicates the capacitor retains about 37% of its initial charge after ${fmtNum(tau)} seconds, and is effectively empty after about ${fmtNum(5 * tau)} seconds.`);
      }

      return {
        answer: `τ = ${fmtNum(tau)} s  |  V_final = ${V0} V`,
        interpretation: `Series RC ${kind} circuit — transient analysis`,
        formula: kind === 'charging' ? 'V(t) = V₀[1 − e^(−t/τ)]    τ = RC' : 'V(t) = V₀·e^(−t/τ)    τ = RC',
        steps,
        insight: `The time constant τ = ${fmtNum(tau)}s determines the circuit's response speed. Because a larger R or C slows the charging or discharging process, engineers choose these values to set the timing of circuits such as debounce filters, oscillators, and delay networks.`,
        graph,
        circuit_type: 'RC',
      };
    }
  }

  // ── DC Parallel ───────────────────────────────────────────────────────────
  if (type === 'dc_parallel') {
    const resistors = comps.filter(c => c.type === 'resistor');
    if (resistors.length >= 2) {
      const inv = resistors.reduce((acc, r) => acc + 1 / r.value, 0);
      const Rtotal = 1 / inv;
      const V = model.sourceVoltage;
      const Itotal = V !== null ? V / Rtotal : null;
      const branchCurrents = V !== null
        ? resistors.map(r => ({ id: r.id, I: V / r.value }))
        : [];

      const resistorList = resistors.map(r => `${r.id} = ${fmtNum(r.value)} Ω`).join(', ');
      const smallestR = Math.min(...resistors.map(r => r.value));

      const steps: string[] = [
        `We are given a parallel network with ${resistorList}${V !== null ? `, connected across a source of ${V} V` : ''}. Because each resistor shares the same two nodes as the source, every branch sees the full source voltage — this is the defining property of a parallel circuit. Our task is to find the equivalent resistance the source sees, and, when a voltage is given, the current in each branch.`,
        '',
        `Since the resistors are in parallel, conductances add. The equivalent resistance comes from summing the reciprocals:`,
        '',
      ];

      if (resistors.length === 2) {
        const r1 = resistors[0].value;
        const r2 = resistors[1].value;
        const rProduct = r1 * r2;
        const rSum = r1 + r2;
        steps.push(`  1/R_total = 1/${fmtNum(r1)} + 1/${fmtNum(r2)}`);
        steps.push(`  1/R_total = ${(1/r1).toFixed(4)} + ${(1/r2).toFixed(4)} = ${fmtNum(inv)}`);
        steps.push('');
        steps.push(`Alternatively, for two resistors in parallel: R_total = (R₁ × R₂)/(R₁ + R₂)`);
        steps.push(`  R_total = (${fmtNum(r1)} × ${fmtNum(r2)})/(${fmtNum(r1)} + ${fmtNum(r2)})`);
        steps.push(`  R_total = ${fmtNum(rProduct)}/${fmtNum(rSum)} = ${fmtNum(Rtotal)} Ω`);
      } else {
        steps.push(`  1/R_total = ${resistors.map(r => `1/${fmtNum(r.value)}`).join(' + ')}`);
        steps.push(`  1/R_total = ${fmtNum(inv)}`);
      }

      steps.push(`  R_total = ${fmtNum(Rtotal)} Ω`);
      steps.push('');

      if (V !== null && Itotal !== null) {
        steps.push(`With the source voltage known, the total current follows from Ohm's Law applied to the equivalent resistance:`);
        steps.push(`  I_total = V / R_total`);
        steps.push(`  I_total = ${V} / ${fmtNum(Rtotal)} = ${fmtNum(Itotal)} A`);
        steps.push('');
        steps.push(`The total current divides among the branches, and because each branch feels the same voltage, each current is set by that branch's resistance alone:`);
        for (const b of branchCurrents) {
          const r = resistors.find(r => r.id === b.id)!;
          steps.push(`  Through ${b.id}: I = V/${r.id} = ${V}/${fmtNum(r.value)} = ${fmtNum(b.I)} A`);
        }
        steps.push('');
        steps.push(`Therefore, the source must supply ${fmtNum(Itotal)} A in total, split across the branches so that the smallest resistance carries the largest share of the current.`);
      }

      return {
        answer: `R_total = ${fmtNum(Rtotal)} Ω${Itotal !== null ? `  |  I_total = ${fmtNum(Itotal)} A` : ''}`,
        interpretation: `DC parallel resistor network — ${resistors.length} branches`,
        formula: '1/R_total = Σ(1/R_i)',
        steps,
        insight: `Note that ${fmtNum(Rtotal)} Ω is less than the smallest resistor (${fmtNum(smallestR)} Ω) — this is always true for parallel resistors. The equivalent resistance decreases as more branches are added.`,
        circuit_type: 'Parallel',
      };
    }
  }

  // ── Voltage Divider ───────────────────────────────────────────────────────
  if (type === 'voltage_divider') {
    const r1 = comps.find(c => c.id === 'R1')?.value ?? get('R1');
    const r2 = comps.find(c => c.id === 'R2')?.value ?? get('R2');
    const Vin = model.sourceVoltage;
    if (r1 !== null && r2 !== null && Vin !== null && r1 !== undefined && r2 !== undefined) {
      const Vout = Vin * (r2 / (r1 + r2));
      const ratio = (Vout / Vin * 100).toFixed(1);
      const Rtotal = r1 + r2;
      const current = Vin / Rtotal;

      const steps: string[] = [
        `We are given a voltage divider with V_in = ${Vin} V feeding R₁ = ${fmtNum(r1)} Ω and R₂ = ${fmtNum(r2)} Ω. In a divider, the input voltage distributes itself across the series chain in proportion to each resistor's share of the total resistance, and we take the output across R₂. Because the resistors are in series, the same current flows through both, which lets us relate V_in and V_out through their resistance ratio.`,
        '',
        `First, the total resistance of the series chain is:`,
        `  R_total = R₁ + R₂ = ${fmtNum(r1)} + ${fmtNum(r2)} = ${fmtNum(Rtotal)} Ω`,
        '',
        `The current through the divider chain is:`,
        `  I = V_in / R_total = ${Vin} / ${fmtNum(Rtotal)} = ${fmtNum(current)} A`,
        '',
        `The output voltage across R₂ is then:`,
        `  V_out = I × R₂ = ${fmtNum(current)} × ${fmtNum(r2)} = ${fmtNum(Vout)} V`,
        '',
        `Alternatively, using the voltage divider formula directly:`,
        `  V_out = V_in × R₂ / (R₁ + R₂)`,
        `  V_out = ${Vin} × ${fmtNum(r2)} / ${fmtNum(Rtotal)}`,
        `  V_out = ${fmtNum(Vout)} V`,
        '',
        `Therefore, ${ratio}% of the input appears across R₂. This ratio depends only on the R₁ : R₂ proportions, so a divider is a simple way to derive a fixed fraction of a known voltage.`,
      ];

      return {
        answer: `V_out = ${fmtNum(Vout)} V  (${ratio}% of V_in)`,
        interpretation: `Voltage divider — resistive potential division`,
        formula: 'V_out = V_in × R₂ / (R₁ + R₂)',
        steps,
        insight: `A voltage divider is a passive circuit — it produces ${ratio}% of V_in across R₂ without any active components. Load it, however, and the drawn current changes the ratio, so dividers are best used for reference voltages feeding high-impedance inputs.`,
        circuit_type: 'Voltage Divider',
      };
    }
  }

  // ── DC Series / Ohm's Law ──────────────────────────────────────────────────
  if (type === 'dc_series' || type === 'unknown') {
    const V = model.sourceVoltage;
    const I = model.sourceCurrent;
    const res = comps.filter(c => c.type === 'resistor');
    const Rtotal = res.length > 1
      ? res.reduce((s, r) => s + r.value, 0)
      : res[0]?.value ?? null;

    if (V !== null && Rtotal !== null) {
      const current = V / Rtotal;
      const power = V * current;

      const steps: string[] = [
        `We are given ${V} V applied across ${res.length > 1 ? `a series combination of ${res.map(r => `${r.id} = ${fmtNum(r.value)} Ω`).join(', ')}` : `a single resistor of ${fmtNum(res[0].value)} Ω`}. The voltage and resistance are known, and we are asked for the current. Ohm's Law relates the three, so the current can be found directly.`,
      ];

      if (res.length > 1) {
        steps.push('');
        steps.push(`Series elements share the same current, so their resistances add together into one equivalent resistance:`);
        steps.push(`  R_total = ${res.map(r => fmtNum(r.value)).join(' + ')} = ${fmtNum(Rtotal)} Ω`);
      }

      steps.push('');
      steps.push(`With V and R_total known, the current is:`);
      steps.push(`  I = V / R`);
      steps.push(`  I = ${V} / ${fmtNum(Rtotal)}`);
      steps.push(`  I = ${fmtNum(current)} A`);
      steps.push('');
      steps.push(`The power the source delivers to the circuit is:`);
      steps.push(`  P = V × I = ${V} × ${fmtNum(current)} = ${fmtNum(power)} W`);
      steps.push('');
      steps.push(`Therefore, ${fmtNum(current)} A flows through the circuit, meaning the source must supply ${fmtNum(current)} amperes and dissipate ${fmtNum(power)} W as heat in the resistors.`);

      return {
        answer: `I = ${fmtNum(current)} A  |  P = ${fmtNum(power)} W`,
        interpretation: `DC series circuit — Ohm's Law analysis`,
        formula: "I = V / R    |    P = V × I",
        steps,
        insight: `A ${V}V source across ${fmtNum(Rtotal)}Ω draws ${fmtNum(current)} A (or ${fmtNum(current * 1000)} mA) and dissipates ${fmtNum(power)} W as heat — a figure that sets the minimum power rating the resistor(s) must meet.`,
        circuit_type: "Ohm's Law",
      };
    }

    if (I !== null && Rtotal !== null) {
      const voltage = I * Rtotal;
      const power = voltage * I;

      const steps: string[] = [
        `We are given a current of ${I} A flowing through a total resistance of ${fmtNum(Rtotal)} Ω. Current and resistance are known, and we need the voltage. Ohm's Law again provides the link.`,
        '',
        `The voltage across the resistance is:`,
        `  V = I × R`,
        `  V = ${I} × ${fmtNum(Rtotal)}`,
        `  V = ${fmtNum(voltage)} V`,
        '',
        `The power delivered to the resistance is:`,
        `  P = V × I = ${fmtNum(voltage)} × ${I} = ${fmtNum(power)} W`,
        '',
        `Therefore, a current of ${I} A through ${fmtNum(Rtotal)} Ω produces a ${fmtNum(voltage)} V drop and dissipates ${fmtNum(power)} W as heat.`,
      ];

      return {
        answer: `V = ${fmtNum(voltage)} V  |  P = ${fmtNum(power)} W`,
        interpretation: `DC circuit — voltage and power from current`,
        formula: 'V = I × R    |    P = I² × R',
        steps,
        insight: `A current of ${I}A through ${fmtNum(Rtotal)}Ω produces a ${fmtNum(voltage)}V drop and dissipates ${fmtNum(power)}W.`,
        circuit_type: "Ohm's Law",
      };
    }

    if (V !== null && I !== null) {
      const R2 = V / I;
      const power = V * I;

      const steps: string[] = [
        `We are given ${V} V and ${I} A and need to find the resistance of the load. Ohm's Law rearranges to give R in terms of V and I.`,
        '',
        `Rearranging V = I × R for R:`,
        `  R = V / I`,
        `  R = ${V} / ${I}`,
        `  R = ${fmtNum(R2)} Ω`,
        '',
        `The power the load consumes is:`,
        `  P = V × I = ${V} × ${I} = ${fmtNum(power)} W`,
        '',
        `Therefore, the load presents ${fmtNum(R2)} Ω to the ${V} V source and draws ${fmtNum(power)} W.`,
      ];

      return {
        answer: `R = ${fmtNum(R2)} Ω  |  P = ${fmtNum(power)} W`,
        interpretation: `DC circuit — resistance and power`,
        formula: 'R = V / I    |    P = V × I',
        steps,
        insight: `The load presents ${fmtNum(R2)}Ω to the ${V}V source, consuming ${fmtNum(power)}W.`,
        circuit_type: "Ohm's Law",
      };
    }
  }

  // ── Power Analysis ─────────────────────────────────────────────────────────
  if (type === 'power_analysis') {
    const pMatch = model.rawQuery.match(/(?:P|power|watt|W)\s*[=:]?\s*(\d+\.?\d*)\s*(mw|kw|w|m|k)?/i);
    const P = pMatch ? parseFloat(pMatch[1]) * (pMatch[2]?.toLowerCase() === 'kw' ? 1e3 : pMatch[2]?.toLowerCase() === 'mw' ? 1e-3 : 1) : null;
    const res = comps.find(c => c.type === 'resistor');
    if (P !== null && res) {
      const current = Math.sqrt(P / res.value);
      const voltage = current * res.value;

      const steps: string[] = [
        `We are given a resistor of ${fmtNum(res.value)} Ω that must dissipate ${P} W and need to find the current and voltage across it. The power equation links P to I and R, and Ohm's Law then closes the loop for V.`,
        '',
        `The power in a resistor can be written two ways:`,
        `  P = I²R    or equivalently    P = V²/R`,
        '',
        `With P and R known, solve for current from P = I²R:`,
        `  I² = P/R`,
        `  I = √(P/R)`,
        `  I = √(${P}/${fmtNum(res.value)})`,
        `  I = ${fmtNum(current)} A`,
        '',
        `Now find the voltage using Ohm's Law:`,
        `  V = I × R`,
        `  V = ${fmtNum(current)} × ${fmtNum(res.value)}`,
        `  V = ${fmtNum(voltage)} V`,
        '',
        `Verification: P = V²/R = ${fmtNum(voltage)}²/${fmtNum(res.value)} ≈ ${fmtNum(voltage*voltage/res.value)} W ✓`,
        '',
        `Therefore, dissipating ${P} W in ${fmtNum(res.value)} Ω requires ${fmtNum(current)} A to flow, producing a ${fmtNum(voltage)} V drop — the resistor's rating must safely exceed both.`,
      ];

      return {
        answer: `I = ${fmtNum(current)} A  |  V = ${fmtNum(voltage)} V`,
        interpretation: 'Power analysis — solving for current and voltage',
        formula: 'I = √(P/R)    |    V = I × R',
        steps,
        insight: `To dissipate ${P}W in ${fmtNum(res.value)}Ω requires ${fmtNum(current)}A flowing through, producing a ${fmtNum(voltage)}V drop across the resistor.`,
        circuit_type: 'Power Analysis',
      };
    }
  }

  // ── Fallback ───────────────────────────────────────────────────────────────
  return {
    answer: 'Unable to determine circuit configuration.',
    interpretation: '',
    formula: '',
    steps: [],
    insight: '',
    circuit_type: 'Unknown',
  };
}

// ── Legacy shim ──────────────────────────────────────────────────────────────
import { buildCircuitModel } from './circuitModel';

export function solve(query: string): ReturnType<typeof solveFromModel> {
  return solveFromModel(buildCircuitModel(query, 'text'));
}
