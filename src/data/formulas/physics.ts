import { FormulaEntry } from '../../types/formula';

export const physicsFormulas: FormulaEntry[] = [
  {
    id: 'newtons-second-law',
    subject: 'Physics',
    topic: 'Classical Mechanics',
    subtopic: 'Dynamics',
    name: "Newton's Second Law of Motion",
    expression: '\\mathbf{F} = m \\mathbf{a}',
    description: 'The net external force acting on a body is equal to the mass of the body multiplied by its acceleration.',
    variables: [
      { symbol: '\\mathbf{F}', definition: 'Net Force Vector', unit: 'N' },
      { symbol: 'm', definition: 'Mass', unit: 'kg' },
      { symbol: '\\mathbf{a}', definition: 'Acceleration Vector', unit: 'm/s²' },
    ],
    siUnits: ['Newtons (N)', 'Kilograms (kg)', 'Meters per second squared (m/s²)'],
    example: {
      given: 'm = 10\\text{ kg}, a = 9.81\\text{ m/s}^2',
      find: 'Force (F)',
      steps: ['F = 10 \\times 9.81'],
      result: 'F = 98.1\\text{ N}',
    },
    applications: ['Vehicle dynamics', 'Rocket propulsion', 'Structural load calculation'],
    tags: ['force', 'mass', 'acceleration', 'dynamics', 'newton'],
  },
];