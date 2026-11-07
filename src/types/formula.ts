export type EngineeringSubject =
  | 'High School Sciences & Math'
  | 'Mathematics'
  | 'Calculus'
  | 'Differential Equations (ODE)'
  | 'Statistics & Probability'
  | 'Numerical Methods'
  | 'Geometry & Trigonometry'
  | 'Physics'
  | 'Chemistry'
  | 'Engineering Mechanics'
  | 'Thermodynamics'
  | 'Fluid Mechanics'
  | 'Engineering Materials'
  | 'Circuit & Network Theory'
  | 'Physical Electronics'
  | 'Analog Electronics'
  | 'Digital Electronics'
  | 'Electromagnetics'
  | 'Instrumentation & Measurements'
  | 'Signals & Systems'
  | 'Control Systems'
  | 'Engineering Drawing & CAD';

export interface Variable {
  symbol: string;
  definition: string;
  unit?: string;
}

export interface FormulaEntry {
  id: string;
  subject: EngineeringSubject;
  topic: string;
  subtopic?: string;
  name: string;
  expression: string;
  description: string;
  variables: Variable[];
  siUnits: string[];
  relatedFormulas?: string[];
  example: {
    given: string;
    find: string;
    steps: string[];
    result: string;
  };
  applications: string[];
  tags: string[];
}