import { FormulaEntry } from '../../types/formula';

export const differentialEquationsFormulas: FormulaEntry[] = [
  {
    id: 'first-order-linear-ode',
    subject: 'Differential Equations (ODE)',
    topic: 'First-Order ODEs',
    subtopic: 'Integrating Factor',
    name: 'First-Order Linear ODE Solution',
    expression: 'y(x) = (1/I(x)) · ∫ [I(x) · Q(x) dx] + C',
    description: 'General solution method for ODEs of the form dy/dx + P(x)y = Q(x) using integrating factor I(x) = e^(∫P(x)dx).',
    variables: [
      { symbol: 'P(x), Q(x)', definition: 'Continuous functions of x' },
      { symbol: 'I(x)', definition: 'Integrating factor e^(∫P(x)dx)' },
      { symbol: 'C', definition: 'Constant of integration' },
    ],
    siUnits: ['Dimensionless / Problem Dependent'],
    example: {
      given: 'dy/dx + y = e^x',
      find: 'General solution y(x)',
      steps: ['I(x) = e^(∫1dx) = e^x', 'y(x) = e^(-x) ∫ (e^x · e^x) dx', 'y(x) = e^(-x) (e^(2x)/2 + C)'],
      result: 'y(x) = 0.5e^x + C·e^(-x)',
    },
    applications: ['RC/RL circuit transient response', 'Chemical reaction kinetics', 'Fluid tank mixing models'],
    tags: ['ode', 'differential equations', 'integrating factor', 'transient analysis'],
  },
];