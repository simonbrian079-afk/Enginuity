export interface FormulaEntity {
  id?: string;
  type: 'Formula' | 'Law' | 'Theory';
  discipline: string;
  topic: string;
  title: string;
  content: string;
  expression: string;
  variables: Array<{ symbol: string; definition: string }>;
  constraints: string[];
}

export const FORMULA_DATABASE: FormulaEntity[] = [
  // --- VECTOR CALCULUS & MATHEMATICS THEOREMS ---
  {
    type: 'Theory',
    discipline: 'Calculus',
    topic: 'Vector Calculus',
    title: "Green's Theorem",
    content: "Definition: Relates a line integral around a simple closed curve C in a 2D plane to a double integral over the enclosed region D.\n\n" +
             "• Circulation Form: ∮_C (P dx + Q dy) = ∬_D (∂Q/∂x - ∂P/∂y) dA\n" +
             "• Flux Form: ∮_C (P dy - Q dx) = ∬_D (∂P/∂x + ∂Q/∂y) dA\n" +
             "• Concept: Summing 2D micro-rotation (vorticity) across an area yields total boundary circulation.\n" +
             "• Applications: Planimetry, calculating planar fluid vorticity, and 2D potential flow analysis.",
    expression: "\\oint_C (P\\,dx + Q\\,dy) = \\iint_D \\left( \\frac{\\partial Q}{\\partial x} - \\frac{\\partial P}{\\partial y} \\right) dA",
    variables: [
      { symbol: "P(x, y)", definition: "Horizontal (x-component) field function" },
      { symbol: "Q(x, y)", definition: "Vertical (y-component) field function" },
      { symbol: "C", definition: "Piecewise-smooth, positively oriented simple closed curve" },
      { symbol: "D", definition: "2D region bounded by curve C" }
    ],
    constraints: [
      "Curve C must be simple, closed, and counter-clockwise oriented",
      "P, Q, and their partial derivatives must be continuous on D"
    ]
  },
  {
    type: 'Theory',
    discipline: 'Calculus',
    topic: 'Vector Calculus',
    title: "Stokes' Theorem",
    content: "Definition: Relates the line integral of a 3D vector field around a closed boundary curve to the surface integral of its curl across an open surface.\n\n" +
             "• Surface Independence: The surface integral depends solely on the boundary curve ∂S.\n" +
             "• Concept: Summing microscopic rotational flux across a surface yields net boundary circulation.\n" +
             "• Applications: Ampère-Maxwell Law derivation, fluid circulation, and induced EMF analysis.",
    expression: "\\iint_S (\\nabla \\times \\mathbf{F}) \\cdot d\\mathbf{S} = \\oint_{\\partial S} \\mathbf{F} \\cdot d\\mathbf{r}",
    variables: [
      { symbol: "\\mathbf{F}", definition: "3D vector field" },
      { symbol: "\\nabla \\times \\mathbf{F}", definition: "Curl of vector field F" },
      { symbol: "S", definition: "Oriented open 3D surface" },
      { symbol: "\\partial S", definition: "Closed boundary curve of surface S" }
    ],
    constraints: [
      "Surface S must be an oriented open surface with a piecewise-smooth boundary",
      "Field F must have continuous first-order partial derivatives"
    ]
  },
  {
    type: 'Theory',
    discipline: 'Calculus',
    topic: 'Vector Calculus',
    title: "Divergence Theorem (Gauss's Theorem)",
    content: "Definition: Relates the total outward flux of a vector field passing through a closed 3D surface to the volume integral of its divergence.\n\n" +
             "• Concept: Net outward flow through an enclosure equals the total source strength inside the volume.\n" +
             "• Differential Form: ∇ · F > 0 indicates a source; ∇ · F < 0 indicates a sink.\n" +
             "• Applications: Fluid continuity equations, heat flow analysis, and electrostatics.",
    expression: "\\iiint_V (\\nabla \\cdot \\mathbf{F})\\,dV = \\oiint_S (\\mathbf{F} \\cdot \\mathbf{n})\\,dS",
    variables: [
      { symbol: "\\mathbf{F}", definition: "Vector field (e.g., fluid velocity, current density)" },
      { symbol: "\\nabla \\cdot \\mathbf{F}", definition: "Divergence (source density)" },
      { symbol: "V", definition: "Enclosed 3D spatial volume" },
      { symbol: "S", definition: "Closed boundary surface enclosing volume V" }
    ],
    constraints: [
      "Surface S must be completely closed and piecewise smooth"
    ]
  },

  // --- CIRCUIT LAWS & THEOREMS ---
  {
    type: 'Law',
    discipline: 'Circuits',
    topic: 'DC Analysis',
    title: "Ohm's Law",
    content: "Definition: The current through a conductor between two points is directly proportional to the voltage across them at constant temperature.\n\n" +
             "• Microscopic Form: J = σ · E (Current density = Conductivity × Electric Field)\n" +
             "• Power Equations: P = V · I = I²R = V² / R\n" +
             "• Applications: DC circuit sizing, trace routing, and component power dissipation.",
    expression: "V = I \\cdot R",
    variables: [
      { symbol: "V", definition: "Voltage in Volts (V)" },
      { symbol: "I", definition: "Current in Amperes (A)" },
      { symbol: "R", definition: "Resistance in Ohms (Ω)" }
    ],
    constraints: [
      "Applies to linear (ohmic) materials at constant temperature"
    ]
  },
  {
    type: 'Law',
    discipline: 'Circuits',
    topic: 'DC Analysis',
    title: "Kirchhoff's Current Law (KCL)",
    content: "Definition: The algebraic sum of electric currents entering any circuit node is strictly equal to zero.\n\n" +
             "• Physical Principle: Direct consequence of the Conservation of Electric Charge.\n" +
             "• Systemic Use: Base principle for Nodal Analysis in linear circuits.\n" +
             "• Applications: PCB current routing, IC node solving, and parallel circuit analysis.",
    expression: "\\sum_{k=1}^{n} I_k = 0",
    variables: [
      { symbol: "I_k", definition: "Current entering (positive) or leaving (negative) the node" },
      { symbol: "n", definition: "Total number of connected branches at the node" }
    ],
    constraints: [
      "Assumes lumped element model (wavelength λ >> circuit dimensions)"
    ]
  },
  {
    type: 'Law',
    discipline: 'Circuits',
    topic: 'DC Analysis',
    title: "Kirchhoff's Voltage Law (KVL)",
    content: "Definition: The algebraic sum of all potential differences (voltage drops and rises) around any closed circuit loop equals zero.\n\n" +
             "• Physical Principle: Direct consequence of the Conservation of Energy in electrostatic fields.\n" +
             "• Systemic Use: Base principle for Mesh and Loop Current Analysis.\n" +
             "• Applications: DC bias verification, power network drops, and filter network solving.",
    expression: "\\sum_{k=1}^{n} V_k = 0",
    variables: [
      { symbol: "V_k", definition: "Voltage drop or rise across element k in the loop" },
      { symbol: "n", definition: "Total number of elements in the loop" }
    ],
    constraints: [
      "Assumes no time-varying magnetic flux cuts directly through the loop area"
    ]
  },
  {
    type: 'Theory',
    discipline: 'Circuits',
    topic: 'Network Theorems',
    title: "Thévenin's Theorem",
    content: "Definition: Any linear two-terminal circuit can be replaced by an equivalent circuit containing a single voltage source (Vth) in series with a resistor (Rth).\n\n" +
             "• Vth Determination: Open-circuit voltage across terminals A-B.\n" +
             "• Rth Determination: Equivalent resistance across A-B with independent sources deactivated.\n" +
             "• Applications: Impedance matching, network reduction, and maximum power transfer (RL = Rth).",
    expression: "V_L = V_{th} \\cdot \\frac{R_L}{R_{th} + R_L}",
    variables: [
      { symbol: "V_{th}", definition: "Thévenin open-circuit voltage" },
      { symbol: "R_{th}", definition: "Thévenin equivalent resistance" },
      { symbol: "R_L", definition: "Connected load resistance" },
      { symbol: "V_L", definition: "Voltage delivered across load" }
    ],
    constraints: [
      "Applicable only to linear bilateral networks"
    ]
  },
  {
    type: 'Theory',
    discipline: 'Circuits',
    topic: 'Network Theorems',
    title: "Norton's Theorem",
    content: "Definition: Any linear two-terminal circuit can be replaced by an equivalent circuit containing a single current source (IN) in parallel with a resistor (RN).\n\n" +
             "• Equivalence: RN = Rth, and IN = Vth / Rth (Source Transformation).\n" +
             "• IN Determination: Short-circuit current across terminals A-B.\n" +
             "• Applications: Transistor small-signal modeling and parallel branch reduction.",
    expression: "I_L = I_N \\cdot \\frac{R_N}{R_N + R_L}",
    variables: [
      { symbol: "I_N", definition: "Norton short-circuit current" },
      { symbol: "R_N", definition: "Norton equivalent resistance (RN = Rth)" },
      { symbol: "R_L", definition: "Load resistance" },
      { symbol: "I_L", definition: "Current delivered to load" }
    ],
    constraints: [
      "Applicable only to linear bilateral networks"
    ]
  },

  // --- ELECTROMAGNETICS LAWS ---
  {
    type: 'Law',
    discipline: 'Electromagnetics',
    topic: 'Electrostatics',
    title: "Gauss's Law for Electricity",
    content: "Definition: The net electric flux through any closed Gaussian surface equals the total enclosed electric charge divided by vacuum permittivity.\n\n" +
             "• Differential Form: ∇ · E = ρ / ε₀\n" +
             "• Concept: Electric field lines originate on positive charges and terminate on negative charges.\n" +
             "• Applications: Field calculations for symmetric cables, capacitors, and semiconductor junctions.",
    expression: "\\oiint_S \\mathbf{E} \\cdot d\\mathbf{A} = \\frac{Q_{enclosed}}{\\varepsilon_0}",
    variables: [
      { symbol: "\\mathbf{E}", definition: "Electric field vector (V/m)" },
      { symbol: "Q_{enclosed}", definition: "Enclosed charge (C)" },
      { symbol: "\\varepsilon_0", definition: "Permittivity constant (8.854 × 10⁻¹² F/m)" }
    ],
    constraints: [
      "Requires a closed 3D Gaussian surface"
    ]
  },
  {
    type: 'Law',
    discipline: 'Electromagnetics',
    topic: 'Electrodynamics',
    title: "Faraday's Law of Induction",
    content: "Definition: A time-varying magnetic flux through a closed conductive loop induces an Electromotive Force (EMF) proportional to the rate of change.\n\n" +
             "• Differential Form: ∇ × E = -∂B/∂t\n" +
             "• Lenz's Law (- Sign): Induced current creates a magnetic field opposing the initial flux change.\n" +
             "• Applications: Transformers, electric motors, AC generators, and inductors.",
    expression: "\\mathcal{E} = -N \\frac{d\\Phi_B}{dt}",
    variables: [
      { symbol: "\\mathcal{E}", definition: "Induced Electromotive Force in Volts (V)" },
      { symbol: "N", definition: "Number of wire turns" },
      { symbol: "\\Phi_B", definition: "Magnetic flux in Webers (Wb)" }
    ],
    constraints: [
      "Valid for motional EMF (moving loop) and transformer EMF (changing field)"
    ]
  },

  // --- TRANSIENT & SIGNAL FORMULAS ---
  {
    type: 'Formula',
    discipline: 'Circuits',
    topic: 'Transient Analysis',
    title: "RC Circuit Charging Voltage",
    content: "Definition: Describes the dynamic time-domain voltage accumulation across a capacitor charging through a resistor from a step DC voltage source.\n\n" +
             "• Time Constant (τ = R · C):\n" +
             "  - t = 1τ → 63.2% charged\n" +
             "  - t = 3τ → 95.0% charged\n" +
             "  - t = 5τ → 99.3% charged (steady-state)\n" +
             "• Applications: Digital delay timing, debouncing switches, low-pass filtering, and DRAM charge.",
    expression: "V_c(t) = V_s \\left(1 - e^{-\\frac{t}{R C}}\\right)",
    variables: [
      { symbol: "V_c(t)", definition: "Capacitor voltage at time t" },
      { symbol: "V_s", definition: "Applied DC source voltage" },
      { symbol: "R", definition: "Series charging resistance" },
      { symbol: "C", definition: "Capacitance in Farads" },
      { symbol: "t", definition: "Time elapsed in seconds" }
    ],
    constraints: [
      "Assumes zero initial charge at t = 0 (Vc(0) = 0V)"
    ]
  },
  {
    type: 'Formula',
    discipline: 'Differential Equations',
    topic: 'Transforms',
    title: "Laplace Transform Definition",
    content: "Definition: An integral transform mapping continuous time-domain signals f(t) into complex frequency-domain functions F(s).\n\n" +
             "• Complex Frequency: s = σ + jω\n" +
             "• Core Benefit: Converts differential equations into s-domain algebraic equations.\n" +
             "• Applications: Control system stability (poles/zeros), transfer functions H(s), and transient solving.",
    expression: "F(s) = \\mathcal{L}\\{f(t)\\} = \\int_0^{\\infty} e^{-st} f(t)\\,dt",
    variables: [
      { symbol: "F(s)", definition: "s-domain transformed complex function" },
      { symbol: "f(t)", definition: "Time-domain signal function for t ≥ 0" },
      { symbol: "s", definition: "Complex frequency variable" }
    ],
    constraints: [
      "Integral must converge (f(t) must be exponentially bounded)"
    ]
  }
];