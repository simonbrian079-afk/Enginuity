import { FormulaEntry } from '../../types/formula';

export const fluidMechanicsFormulas: FormulaEntry[] = [
  {
    id: 'bernoulli-equation',
    subject: 'Fluid Mechanics',
    topic: 'Fluid Dynamics',
    subtopic: 'Inviscid Flow',
    name: "Bernoulli's Equation",
    expression: 'P + \\frac{1}{2}\\rho v^2 + \\rho g h = \\text{constant}',
    description: 'Describes the conservation of energy for an incompressible, inviscid fluid in steady flow along a streamline.',
    variables: [
      { symbol: 'P', definition: 'Static pressure', unit: 'Pa' },
      { symbol: '\\rho', definition: 'Fluid density', unit: 'kg/m^3' },
      { symbol: 'v', definition: 'Fluid velocity', unit: 'm/s' },
      { symbol: 'g', definition: 'Acceleration due to gravity', unit: 'm/s^2' },
      { symbol: 'h', definition: 'Elevation above reference plane', unit: 'm' }
    ],
    siUnits: ['Pascals (Pa)', 'Joules per cubic meter (J/m^3)'],
    example: { 
      given: 'P_1 = 101\\text{ kPa}, v_1 = 2\\text{ m/s}, h_1 = 0\\text{ m}, \\rho = 1000\\text{ kg/m}^3, v_2 = 5\\text{ m/s}, h_2 = 0\\text{ m}', 
      find: 'P_2', 
      steps: [
        '101000 + 0.5(1000)(2^2) = P_2 + 0.5(1000)(5^2)', 
        '101000 + 2000 = P_2 + 12500'
      ], 
      result: 'P_2 = 90500\\text{ Pa}' 
    },
    applications: ['Venturi tubes', 'Aircraft lift', 'Pitot tubes'],
    tags: ['bernoulli', 'fluids', 'pressure', 'velocity', 'energy']
  },
  {
    id: 'reynolds-number',
    subject: 'Fluid Mechanics',
    topic: 'Fluid Dynamics',
    subtopic: 'Viscous Flow',
    name: 'Reynolds Number',
    expression: 'Re = \\frac{\\rho v L}{\\mu} = \\frac{v L}{\\nu}',
    description: 'A dimensionless quantity used to predict fluid flow patterns (laminar vs. turbulent) based on the ratio of inertial forces to viscous forces.',
    variables: [
      { symbol: 'Re', definition: 'Reynolds Number (dimensionless)' },
      { symbol: '\\rho', definition: 'Fluid density', unit: 'kg/m^3' },
      { symbol: 'v', definition: 'Characteristic velocity', unit: 'm/s' },
      { symbol: 'L', definition: 'Characteristic length (e.g., pipe diameter)', unit: 'm' },
      { symbol: '\\mu', definition: 'Dynamic viscosity', unit: 'Pa\\cdot s' },
      { symbol: '\\nu', definition: 'Kinematic viscosity (\\mu/\\rho)', unit: 'm^2/s' }
    ],
    siUnits: ['Dimensionless'],
    example: { 
      given: '\\rho = 1000\\text{ kg/m}^3, v = 1.5\\text{ m/s}, L = 0.05\\text{ m}, \\mu = 0.001\\text{ Pa}\\cdot\\text{s}', 
      find: 'Re', 
      steps: ['Re = \\frac{(1000)(1.5)(0.05)}{0.001}'], 
      result: 'Re = 75000 \\text{ (Turbulent flow)}' 
    },
    applications: ['Pipe flow sizing', 'Wind tunnel testing scaling', 'Drag calculation'],
    tags: ['reynolds', 'turbulence', 'laminar', 'viscosity', 'fluids']
  },
  {
    id: 'continuity-equation',
    subject: 'Fluid Mechanics',
    topic: 'Fluid Dynamics',
    subtopic: 'Mass Conservation',
    name: 'Continuity Equation (1D Incompressible)',
    expression: 'A_1 v_1 = A_2 v_2',
    description: 'The principle of conservation of mass for a steady, incompressible 1D flow through a tube or pipe.',
    variables: [
      { symbol: 'A_1, A_2', definition: 'Cross-sectional areas at points 1 and 2', unit: 'm^2' },
      { symbol: 'v_1, v_2', definition: 'Average fluid velocities at points 1 and 2', unit: 'm/s' }
    ],
    siUnits: ['Cubic meters per second (m^3/s)'],
    example: { 
      given: 'A_1 = 0.1\\text{ m}^2, v_1 = 2\\text{ m/s}, A_2 = 0.05\\text{ m}^2', 
      find: 'v_2', 
      steps: ['(0.1)(2) = (0.05)v_2', 'v_2 = \\frac{0.2}{0.05}'], 
      result: 'v_2 = 4\\text{ m/s}' 
    },
    applications: ['Nozzle and diffuser design', 'Pipeline flow rates'],
    tags: ['continuity', 'mass conservation', 'flow rate', 'fluids']
  }
];