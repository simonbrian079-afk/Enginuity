import { FormulaEntry } from '../../types/formula';

export const thermodynamicsFormulas: FormulaEntry[] = [
  {
    id: 'first-law-thermodynamics',
    subject: 'Thermodynamics',
    topic: 'Laws of Thermodynamics',
    subtopic: 'Energy Conservation',
    name: 'First Law (Closed System)',
    expression: '\\Delta U = Q - W',
    description: 'The change in internal energy of a closed system is equal to the heat added to the system minus the work done by the system on its surroundings.',
    variables: [
      { symbol: '\\Delta U', definition: 'Change in internal energy', unit: 'J' },
      { symbol: 'Q', definition: 'Heat added to the system', unit: 'J' },
      { symbol: 'W', definition: 'Work done by the system', unit: 'J' }
    ],
    siUnits: ['Joules (J)'],
    example: { 
      given: 'Q = 500\\text{ J}, W = 200\\text{ J}', 
      find: '\\Delta U', 
      steps: ['\\Delta U = 500 - 200'], 
      result: '\\Delta U = 300\\text{ J}' 
    },
    applications: ['Heat engines', 'Refrigeration cycles', 'Calorimetry'],
    tags: ['thermodynamics', 'first law', 'energy', 'heat', 'work']
  },
  {
    id: 'carnot-efficiency',
    subject: 'Thermodynamics',
    topic: 'Power Cycles',
    subtopic: 'Ideal Cycles',
    name: 'Carnot Thermal Efficiency',
    expression: '\\eta_{\\text{th}} = 1 - \\frac{T_C}{T_H}',
    description: 'The maximum possible efficiency of a heat engine operating between two thermal reservoirs at temperatures T_H and T_C.',
    variables: [
      { symbol: '\\eta_{\\text{th}}', definition: 'Thermal efficiency (dimensionless)' },
      { symbol: 'T_C', definition: 'Absolute temperature of the cold reservoir', unit: 'K' },
      { symbol: 'T_H', definition: 'Absolute temperature of the hot reservoir', unit: 'K' }
    ],
    siUnits: ['Dimensionless (Ratio)'],
    example: { 
      given: 'T_H = 800\\text{ K}, T_C = 300\\text{ K}', 
      find: '\\eta_{\\text{th}}', 
      steps: ['\\eta_{\\text{th}} = 1 - \\frac{300}{800}', '\\eta_{\\text{th}} = 1 - 0.375'], 
      result: '\\eta_{\\text{th}} = 0.625 \\text{ (or 62.5\\%)}' 
    },
    applications: ['Power plant design', 'Theoretical limits of engines', 'Heat pumps'],
    tags: ['carnot', 'efficiency', 'second law', 'thermodynamics']
  },
  {
    id: 'enthalpy',
    subject: 'Thermodynamics',
    topic: 'Thermodynamic Properties',
    subtopic: 'State Functions',
    name: 'Enthalpy Definition',
    expression: 'H = U + PV',
    description: 'A measurement of energy in a thermodynamic system, representing the total heat content of a system at constant pressure.',
    variables: [
      { symbol: 'H', definition: 'Enthalpy', unit: 'J' },
      { symbol: 'U', definition: 'Internal energy', unit: 'J' },
      { symbol: 'P', definition: 'Absolute pressure', unit: 'Pa' },
      { symbol: 'V', definition: 'Volume', unit: 'm^3' }
    ],
    siUnits: ['Joules (J)'],
    example: { 
      given: 'U = 1500\\text{ J}, P = 101325\\text{ Pa}, V = 0.02\\text{ m}^3', 
      find: 'H', 
      steps: ['H = 1500 + (101325)(0.02)', 'H = 1500 + 2026.5'], 
      result: 'H = 3526.5\\text{ J}' 
    },
    applications: ['Open system analysis', 'Chemical reaction heat', 'Steam turbines'],
    tags: ['enthalpy', 'energy', 'thermodynamics', 'state variable']
  }
];