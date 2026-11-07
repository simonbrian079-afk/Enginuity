import { FormulaEntry } from '../../types/formula';

export const circuitFormulas: FormulaEntry[] = [
  // DC Analysis & Fundamentals
  {
    id: 'ohms-law',
    subject: 'Circuit & Network Theory',
    topic: 'DC Analysis',
    subtopic: 'Fundamentals',
    name: "Ohm's Law",
    expression: 'V = I \\cdot R',
    description: 'The fundamental relationship between voltage, current, and resistance in an ideal conductor.',
    variables: [
      { symbol: 'V', definition: 'Voltage', unit: 'V' },
      { symbol: 'I', definition: 'Current', unit: 'A' },
      { symbol: 'R', definition: 'Resistance', unit: '\\Omega' }
    ],
    siUnits: ['Volts (V)'],
    example: { given: 'I = 3\\text{ A}, R = 4\\,\\Omega', find: 'V', steps: ['V = 3 \\cdot 4'], result: 'V = 12\\text{ V}' },
    applications: ['Basic circuit analysis', 'Component sizing'],
    tags: ['dc', 'ohms', 'voltage', 'current']
  },
  {
    id: 'kcl',
    subject: 'Circuit & Network Theory',
    topic: 'DC Analysis',
    subtopic: 'Network Laws',
    name: "Kirchhoff's Current Law (KCL)",
    expression: '\\sum_{k=1}^{n} I_k = 0',
    description: 'The algebraic sum of all currents entering and exiting a node must equal zero (Conservation of Charge).',
    variables: [
      { symbol: 'I_k', definition: 'Current in the k-th branch', unit: 'A' },
      { symbol: 'n', definition: 'Total number of branches connected to the node' }
    ],
    siUnits: ['Amperes (A)'],
    example: { given: 'I_{in1} = 5\\text{A}, I_{in2} = 2\\text{A}', find: 'I_{out}', steps: ['I_{in1} + I_{in2} - I_{out} = 0', '5 + 2 = I_{out}'], result: 'I_{out} = 7\\text{ A}' },
    applications: ['Nodal analysis', 'Parallel circuits'],
    tags: ['kcl', 'current', 'node', 'kirchhoff']
  },
  {
    id: 'kvl',
    subject: 'Circuit & Network Theory',
    topic: 'DC Analysis',
    subtopic: 'Network Laws',
    name: "Kirchhoff's Voltage Law (KVL)",
    expression: '\\sum_{k=1}^{n} V_k = 0',
    description: 'The algebraic sum of all voltages around any closed loop in a circuit must equal zero (Conservation of Energy).',
    variables: [
      { symbol: 'V_k', definition: 'Voltage across the k-th component', unit: 'V' }
    ],
    siUnits: ['Volts (V)'],
    example: { given: 'V_{source} = 12\\text{V}, V_{R1} = 5\\text{V}', find: 'V_{R2} in series', steps: ['12 - 5 - V_{R2} = 0'], result: 'V_{R2} = 7\\text{ V}' },
    applications: ['Mesh analysis', 'Series circuits'],
    tags: ['kvl', 'voltage', 'loop', 'kirchhoff']
  },
  {
    id: 'voltage-divider',
    subject: 'Circuit & Network Theory',
    topic: 'DC Analysis',
    subtopic: 'Circuit Theorems',
    name: 'Voltage Divider Rule',
    expression: 'V_x = V_{total} \\left( \\frac{R_x}{R_{eq}} \\right)',
    description: 'Determines the voltage drop across a specific resistor in a series circuit.',
    variables: [
      { symbol: 'V_x', definition: 'Voltage across resistor x', unit: 'V' },
      { symbol: 'V_{total}', definition: 'Total source voltage', unit: 'V' },
      { symbol: 'R_x', definition: 'Resistance of target resistor', unit: '\\Omega' },
      { symbol: 'R_{eq}', definition: 'Total series equivalent resistance', unit: '\\Omega' }
    ],
    siUnits: ['Volts (V)'],
    example: { given: 'V_{total} = 10\\text{V}, R_1 = 2\\,\\Omega, R_2 = 3\\,\\Omega', find: 'V_{R2}', steps: ['V_{R2} = 10 \\cdot \\frac{3}{2 + 3}', 'V_{R2} = 10 \\cdot 0.6'], result: 'V_{R2} = 6\\text{ V}' },
    applications: ['Sensor biasing', 'Reference voltages'],
    tags: ['voltage divider', 'series', 'dc']
  },
  
  // AC Analysis & Impedance
  {
    id: 'capacitive-reactance',
    subject: 'Circuit & Network Theory',
    topic: 'AC Analysis',
    subtopic: 'Impedance',
    name: 'Capacitive Reactance',
    expression: 'X_C = \\frac{1}{2 \\pi f C} = \\frac{1}{\\omega C}',
    description: 'The opposition a capacitor presents to alternating current, which decreases as frequency increases.',
    variables: [
      { symbol: 'X_C', definition: 'Capacitive Reactance', unit: '\\Omega' },
      { symbol: 'f', definition: 'Frequency', unit: 'Hz' },
      { symbol: 'C', definition: 'Capacitance', unit: 'F' },
      { symbol: '\\omega', definition: 'Angular frequency', unit: 'rad/s' }
    ],
    siUnits: ['Ohms (\\Omega)'],
    example: { given: 'f = 60\\text{ Hz}, C = 10\\mu\\text{F}', find: 'X_C', steps: ['X_C = \\frac{1}{2 \\pi (60) (10 \\times 10^{-6})}'], result: 'X_C \\approx 265.26\\,\\Omega' },
    applications: ['Filter design', 'Power factor correction'],
    tags: ['ac', 'capacitor', 'reactance', 'impedance']
  },
  {
    id: 'inductive-reactance',
    subject: 'Circuit & Network Theory',
    topic: 'AC Analysis',
    subtopic: 'Impedance',
    name: 'Inductive Reactance',
    expression: 'X_L = 2 \\pi f L = \\omega L',
    description: 'The opposition an inductor presents to alternating current, which increases as frequency increases.',
    variables: [
      { symbol: 'X_L', definition: 'Inductive Reactance', unit: '\\Omega' },
      { symbol: 'f', definition: 'Frequency', unit: 'Hz' },
      { symbol: 'L', definition: 'Inductance', unit: 'H' }
    ],
    siUnits: ['Ohms (\\Omega)'],
    example: { given: 'f = 50\\text{ Hz}, L = 0.1\\text{ H}', find: 'X_L', steps: ['X_L = 2 \\pi (50) (0.1)'], result: 'X_L \\approx 31.42\\,\\Omega' },
    applications: ['Chokes', 'Motor windings', 'RF filters'],
    tags: ['ac', 'inductor', 'reactance', 'impedance']
  },
  {
    id: 'resonant-frequency',
    subject: 'Circuit & Network Theory',
    topic: 'AC Analysis',
    subtopic: 'Resonance',
    name: 'LC Resonant Frequency',
    expression: 'f_r = \\frac{1}{2 \\pi \\sqrt{LC}}',
    description: 'The frequency at which capacitive and inductive reactances are equal in magnitude and cancel out.',
    variables: [
      { symbol: 'f_r', definition: 'Resonant Frequency', unit: 'Hz' },
      { symbol: 'L', definition: 'Inductance', unit: 'H' },
      { symbol: 'C', definition: 'Capacitance', unit: 'F' }
    ],
    siUnits: ['Hertz (Hz)'],
    example: { given: 'L = 1\\text{mH}, C = 1\\mu\\text{F}', find: 'f_r', steps: ['f_r = \\frac{1}{2 \\pi \\sqrt{10^{-3} \\cdot 10^{-6}}}'], result: 'f_r \\approx 5032.9\\text{ Hz}' },
    applications: ['Radio tuning', 'Bandpass filters', 'Oscillators'],
    tags: ['resonance', 'lc circuit', 'frequency', 'ac']
  },

  // Transients
  {
    id: 'rc-charging-voltage',
    subject: 'Circuit & Network Theory',
    topic: 'Transient Analysis',
    subtopic: 'First-Order Circuits',
    name: 'RC Capacitor Charging Voltage',
    expression: 'V_C(t) = V_S \\left( 1 - e^{-\\frac{t}{RC}} \\right)',
    description: 'The voltage across a capacitor as it charges from a DC source over time.',
    variables: [
      { symbol: 'V_C(t)', definition: 'Capacitor voltage at time t', unit: 'V' },
      { symbol: 'V_S', definition: 'Source DC voltage', unit: 'V' },
      { symbol: 't', definition: 'Time since switch closed', unit: 's' },
      { symbol: 'R', definition: 'Series resistance', unit: '\\Omega' },
      { symbol: 'C', definition: 'Capacitance', unit: 'F' }
    ],
    siUnits: ['Volts (V)'],
    example: { given: 'V_S = 5\\text{V}, R = 1\\text{k}\\Omega, C = 1\\mu\\text{F}, t = 1\\text{ms}', find: 'V_C(1\\text{ms})', steps: ['RC = 10^3 \\cdot 10^{-6} = 10^{-3}\\text{s}', 'V_C = 5(1 - e^{-1})'], result: 'V_C \\approx 3.16\\text{ V}' },
    applications: ['Timing circuits', 'Debouncing', 'Delay generation'],
    tags: ['transient', 'capacitor', 'rc time constant', 'charging']
  }
];