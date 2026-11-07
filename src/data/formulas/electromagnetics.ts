import { FormulaEntry } from '../../types/formula';

export const electromagneticsFormulas: FormulaEntry[] = [
  {
    id: 'maxwell-faraday-equation',
    subject: 'Electromagnetics',
    topic: "Maxwell's Equations",
    subtopic: 'Time-Varying Fields',
    name: 'Maxwell-Faraday Equation (Differential Form)',
    expression: '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}',
    description: 'States that a time-varying magnetic field creates a spatially-varying, non-conservative electric field (electromagnetic induction).',
    variables: [
      { symbol: '\\nabla \\times \\mathbf{E}', definition: 'Curl of the electric field intensity', unit: 'V/m^2' },
      { symbol: '\\mathbf{B}', definition: 'Magnetic flux density', unit: 'T' },
      { symbol: 't', definition: 'Time', unit: 's' }
    ],
    siUnits: ['Volts per meter squared (V/m^2)', 'Tesla per second (T/s)'],
    example: { 
      given: '\\mathbf{B}(t) = B_0 \\cos(\\omega t) \\hat{\\mathbf{z}}', 
      find: '\\nabla \\times \\mathbf{E}', 
      steps: [
        '\\frac{\\partial \\mathbf{B}}{\\partial t} = -\\omega B_0 \\sin(\\omega t) \\hat{\\mathbf{z}}',
        '\\nabla \\times \\mathbf{E} = -(-\\omega B_0 \\sin(\\omega t) \\hat{\\mathbf{z}})'
      ], 
      result: '\\nabla \\times \\mathbf{E} = \\omega B_0 \\sin(\\omega t) \\hat{\\mathbf{z}}' 
    },
    applications: ['Electric generators', 'Transformers', 'Induction motors'],
    tags: ['maxwell', 'faraday', 'curl', 'induction', 'magnetic field']
  },
  {
    id: 'gauss-law-electricity',
    subject: 'Electromagnetics',
    topic: "Maxwell's Equations",
    subtopic: 'Electrostatics',
    name: "Gauss's Law for Electricity",
    expression: '\\nabla \\cdot \\mathbf{E} = \\frac{\\rho_v}{\\varepsilon_0}',
    description: 'States that the outward flux of an electric field through a closed surface is proportional to the total electric charge enclosed.',
    variables: [
      { symbol: '\\nabla \\cdot \\mathbf{E}', definition: 'Divergence of the electric field', unit: 'V/m^2' },
      { symbol: '\\rho_v', definition: 'Volume charge density', unit: 'C/m^3' },
      { symbol: '\\varepsilon_0', definition: 'Vacuum permittivity (8.854 \\times 10^{-12})', unit: 'F/m' }
    ],
    siUnits: ['Volts per square meter (V/m^2)'],
    example: { 
      given: '\\text{Point charge } Q \\text{ at origin, spherical symmetry}', 
      find: '\\mathbf{E}(r)', 
      steps: [
        '\\oint \\mathbf{E} \\cdot d\\mathbf{A} = \\frac{Q_{enc}}{\\varepsilon_0}',
        'E(4\\pi r^2) = \\frac{Q}{\\varepsilon_0}'
      ], 
      result: '\\mathbf{E} = \\frac{Q}{4\\pi \\varepsilon_0 r^2} \\hat{\\mathbf{r}}' 
    },
    applications: ['Capacitor plate design', 'Charge distribution modeling', 'Electrostatic shielding'],
    tags: ['gauss', 'maxwell', 'electrostatics', 'divergence', 'charge']
  },
  {
    id: 'ampere-force-law',
    subject: 'Electromagnetics',
    topic: 'Magnetostatics',
    subtopic: 'Magnetic Forces',
    name: 'Lorentz Force Law',
    expression: '\\mathbf{F} = q(\\mathbf{E} + \\mathbf{v} \\times \\mathbf{B})',
    description: 'The total force exerted on a point charge by electromagnetic fields.',
    variables: [
      { symbol: '\\mathbf{F}', definition: 'Force vector', unit: 'N' },
      { symbol: 'q', definition: 'Electric charge', unit: 'C' },
      { symbol: '\\mathbf{E}', definition: 'Electric field vector', unit: 'V/m' },
      { symbol: '\\mathbf{v}', definition: 'Velocity vector of the charge', unit: 'm/s' },
      { symbol: '\\mathbf{B}', definition: 'Magnetic field vector', unit: 'T' }
    ],
    siUnits: ['Newtons (N)'],
    example: { 
      given: 'q = 1\\text{ C}, \\mathbf{v} = 10\\hat{\\mathbf{x}}\\text{ m/s}, \\mathbf{B} = 2\\hat{\\mathbf{y}}\\text{ T}, \\mathbf{E} = 0', 
      find: '\\mathbf{F}', 
      steps: [
        '\\mathbf{F} = 1(0 + (10\\hat{\\mathbf{x}} \\times 2\\hat{\\mathbf{y}}))',
        '\\hat{\\mathbf{x}} \\times \\hat{\\mathbf{y}} = \\hat{\\mathbf{z}}'
      ], 
      result: '\\mathbf{F} = 20\\hat{\\mathbf{z}}\\text{ N}' 
    },
    applications: ['Particle accelerators', 'Mass spectrometers', 'Hall effect sensors'],
    tags: ['lorentz', 'force', 'magnetic field', 'electric field', 'charge']
  }
];