import { FormulaEntry } from '../../types/formula';

export const mathematicsFormulas: FormulaEntry[] = [
  {
    id: 'quadratic-formula',
    subject: 'Mathematics',
    topic: 'Algebra',
    subtopic: 'Polynomial Equations',
    name: 'Quadratic Formula',
    expression: 'x = (-b ± √(b² - 4ac)) / (2a)',
    description: 'Calculates the roots of a second-degree polynomial equation ax² + bx + c = 0.',
    variables: [
      { symbol: 'a, b, c', definition: 'Coefficients of the polynomial (a ≠ 0)' },
      { symbol: 'x', definition: 'Roots/solutions of the equation' },
    ],
    siUnits: ['Dimensionless / Problem Specific'],
    example: {
      given: 'x² - 5x + 6 = 0 (a=1, b=-5, c=6)',
      find: 'Roots x',
      steps: ['x = (5 ± √(25 - 24)) / 2', 'x = (5 ± 1) / 2'],
      result: 'x₁ = 3, x₂ = 2',
    },
    applications: ['Trajectory analysis', 'Optimization problems', 'Control system stability'],
    tags: ['algebra', 'quadratic', 'roots', 'polynomial'],
  },
  {
    id: 'euler-identity',
    subject: 'Mathematics',
    topic: 'Complex Numbers',
    subtopic: 'Euler\'s Formula',
    name: 'Euler\'s Formula',
    expression: 'e^(iθ) = cos(θ) + i·sin(θ)',
    description: 'Establishes the fundamental relationship between trigonometric functions and complex exponential functions.',
    variables: [
      { symbol: 'θ', definition: 'Angle in radians' },
      { symbol: 'i', definition: 'Imaginary unit (√-1)' },
      { symbol: 'e', definition: 'Euler\'s constant (~2.71828)' },
    ],
    siUnits: ['Radians (rad)'],
    example: {
      given: 'θ = π rad',
      find: 'e^(iπ)',
      steps: ['e^(iπ) = cos(π) + i·sin(π)', 'e^(iπ) = -1 + i(0)'],
      result: 'e^(iπ) + 1 = 0',
    },
    applications: ['AC circuit analysis', 'Fourier transform', 'Quantum mechanics'],
    tags: ['complex numbers', 'euler', 'trigonometry', 'phasor'],
  },
];