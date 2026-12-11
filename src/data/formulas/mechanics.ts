import { FormulaEntry } from '../../types/formula';

export const mechanicsFormulas: FormulaEntry[] = [
  {
    id: 'bending-stress',
    subject: 'Engineering Mechanics',
    topic: 'Mechanics of Materials',
    subtopic: 'Beam Deflection',
    name: 'Flexural (Bending) Stress',
    expression: '\\sigma = \\frac{M \\cdot y}{I}',
    description: 'Calculates the normal stress induced in a beam subjected to a bending moment.',
    variables: [
      { symbol: '\\sigma', definition: 'Bending stress', unit: 'Pa' },
      { symbol: 'M', definition: 'Internal bending moment', unit: 'N\\cdot m' },
      { symbol: 'y', definition: 'Perpendicular distance from the neutral axis', unit: 'm' },
      { symbol: 'I', definition: 'Area moment of inertia of the cross-section', unit: 'm^4' }
    ],
    siUnits: ['Pascals (Pa)', 'Megapascals (MPa)'],
    example: { 
      given: 'M = 10\\text{ kN}\\cdot\\text{m}, y = 0.1\\text{ m}, I = 5 \\times 10^{-5}\\text{ m}^4', 
      find: 'Maximum stress \\sigma', 
      steps: [
        '\\sigma = \\frac{10000 \\cdot 0.1}{5 \\times 10^{-5}}',
        '\\sigma = \\frac{1000}{5 \\times 10^{-5}} = 20,000,000\\text{ Pa}'
      ], 
      result: '\\sigma = 20\\text{ MPa}' 
    },
    applications: ['Bridge design', 'Floor joist sizing', 'Chassis engineering'],
    tags: ['stress', 'bending', 'beams', 'inertia', 'mechanics']
  },
  {
    id: 'torsional-shear-stress',
    subject: 'Engineering Mechanics',
    topic: 'Mechanics of Materials',
    subtopic: 'Torsion',
    name: 'Torsional Shear Stress',
    expression: '\\tau = \\frac{T \\cdot r}{J}',
    description: 'Calculates the shear stress in a circular shaft subjected to a twisting moment (torque).',
    variables: [
      { symbol: '\\tau', definition: 'Shear stress', unit: 'Pa' },
      { symbol: 'T', definition: 'Applied torque', unit: 'N\\cdot m' },
      { symbol: 'r', definition: 'Radial distance from the center', unit: 'm' },
      { symbol: 'J', definition: 'Polar moment of inertia', unit: 'm^4' }
    ],
    siUnits: ['Pascals (Pa)', 'Megapascals (MPa)'],
    example: { 
      given: 'T = 500\\text{ N}\\cdot\\text{m}, r = 0.025\\text{ m}, J = 6.14 \\times 10^{-7}\\text{ m}^4', 
      find: '\\tau_{max}', 
      steps: [
        '\\tau = \\frac{500 \\cdot 0.025}{6.14 \\times 10^{-7}}',
        '\\tau \\approx 20,358,306\\text{ Pa}'
      ], 
      result: '\\tau \\approx 20.36\\text{ MPa}' 
    },
    applications: ['Drive shafts', 'Axles', 'Drill bits'],
    tags: ['torsion', 'shear', 'stress', 'torque', 'mechanics']
  },
  {
    id: 'statics-equilibrium',
    subject: 'Engineering Mechanics',
    topic: 'Statics',
    subtopic: 'Equilibrium',
    name: 'Equations of 2D Equilibrium',
    expression: '\\sum F_x = 0, \\quad \\sum F_y = 0, \\quad \\sum M_O = 0',
    description: 'The fundamental conditions for a rigid body to remain at rest in a two-dimensional plane.',
    variables: [
      { symbol: '\\sum F_x', definition: 'Sum of forces in the x-direction', unit: 'N' },
      { symbol: '\\sum F_y', definition: 'Sum of forces in the y-direction', unit: 'N' },
      { symbol: '\\sum M_O', definition: 'Sum of moments about point O', unit: 'N\\cdot m' }
    ],
    siUnits: ['Newtons (N)', 'Newton-meters (N\\cdot m)'],
    example: { 
      given: 'Simply supported beam, length 10m, point load 100N at 5m. Point A at 0m, Point B at 10m.', 
      find: 'Reaction forces R_A and R_B', 
      steps: [
        '\\sum M_A = 0 \\implies 100(5) - R_B(10) = 0 \\implies R_B = 50\\text{N}',
        '\\sum F_y = 0 \\implies R_A + R_B - 100 = 0 \\implies R_A = 50\\text{N}'
      ], 
      result: 'R_A = 50\\text{ N}, R_B = 50\\text{ N}' 
    },
    applications: ['Truss analysis', 'Building foundations', 'Crane design'],
    tags: ['statics', 'equilibrium', 'forces', 'moments']
  }
];