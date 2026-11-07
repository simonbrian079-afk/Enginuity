import { FormulaEntry } from '../../types/formula';

export const calculusFormulas: FormulaEntry[] = [
  // Differential Calculus
  {
    id: 'chain-rule',
    subject: 'Calculus',
    topic: 'Differential Calculus',
    subtopic: 'Rules of Differentiation',
    name: 'Chain Rule',
    expression: '\\frac{d}{dx}[f(g(x))] = f\'(g(x)) \\cdot g\'(x)',
    description: 'A formula to compute the derivative of a composite function.',
    variables: [
      { symbol: 'f(x)', definition: 'Outer function' },
      { symbol: 'g(x)', definition: 'Inner function' }
    ],
    siUnits: ['Dimensionless (Rate of Change)'],
    example: { 
      given: 'y = \\sin(x^2)', 
      find: '\\frac{dy}{dx}', 
      steps: [
        'f(u) = \\sin(u), u = g(x) = x^2',
        'f\'(u) = \\cos(u), g\'(x) = 2x',
        'y\' = \\cos(x^2) \\cdot 2x'
      ], 
      result: '\\frac{dy}{dx} = 2x \\cos(x^2)' 
    },
    applications: ['Kinematics', 'Optimization', 'Related rates'],
    tags: ['derivative', 'chain rule', 'calculus', 'differentiation']
  },
  {
    id: 'product-rule',
    subject: 'Calculus',
    topic: 'Differential Calculus',
    subtopic: 'Rules of Differentiation',
    name: 'Product Rule',
    expression: '\\frac{d}{dx}[u(x)v(x)] = u\'(x)v(x) + u(x)v\'(x)',
    description: 'A formula used to find the derivatives of products of two or more functions.',
    variables: [
      { symbol: 'u(x)', definition: 'First differentiable function' },
      { symbol: 'v(x)', definition: 'Second differentiable function' }
    ],
    siUnits: ['Dimensionless (Rate of Change)'],
    example: { 
      given: 'y = x^2 e^x', 
      find: '\\frac{dy}{dx}', 
      steps: [
        'u = x^2, u\' = 2x',
        'v = e^x, v\' = e^x',
        'y\' = (2x)(e^x) + (x^2)(e^x)'
      ], 
      result: '\\frac{dy}{dx} = e^x(x^2 + 2x)' 
    },
    applications: ['Signal processing', 'Quantum mechanics', 'Thermodynamic rates'],
    tags: ['derivative', 'product rule', 'calculus']
  },

  // Integral Calculus
  {
    id: 'integration-by-parts',
    subject: 'Calculus',
    topic: 'Integral Calculus',
    subtopic: 'Integration Techniques',
    name: 'Integration by Parts',
    expression: '\\int u \\, dv = uv - \\int v \\, du',
    description: 'A process that finds the integral of a product of functions in terms of the integral of the product of their derivative and antiderivative.',
    variables: [
      { symbol: 'u', definition: 'Function chosen to be differentiated' },
      { symbol: 'dv', definition: 'Function chosen to be integrated' }
    ],
    siUnits: ['Dimensionless (Accumulation)'],
    example: { 
      given: '\\int x e^x \\, dx', 
      find: 'The indefinite integral', 
      steps: [
        'Let u = x \\implies du = dx',
        'Let dv = e^x dx \\implies v = e^x',
        '= x e^x - \\int e^x dx'
      ], 
      result: 'x e^x - e^x + C' 
    },
    applications: ['Fourier series coefficients', 'Work calculations', 'Center of mass'],
    tags: ['integral', 'integration by parts', 'calculus']
  },

  // Differential Equations
  {
    id: 'first-order-linear-ode',
    subject: 'Differential Equations (ODE)',
    topic: 'First-Order ODEs',
    subtopic: 'Integrating Factor',
    name: 'First-Order Linear ODE Solution',
    expression: 'y(x) = \\frac{1}{I(x)} \\int I(x) Q(x) \\, dx + \\frac{C}{I(x)} \\quad \\text{where } I(x) = e^{\\int P(x) \\, dx}',
    description: 'General solution method for ODEs of the form \\frac{dy}{dx} + P(x)y = Q(x) using an integrating factor.',
    variables: [
      { symbol: 'P(x)', definition: 'Coefficient function of y' },
      { symbol: 'Q(x)', definition: 'Non-homogeneous term' },
      { symbol: 'I(x)', definition: 'Integrating factor' }
    ],
    siUnits: ['Problem Dependent'],
    example: { 
      given: '\\frac{dy}{dx} + y = e^x', 
      find: 'y(x)', 
      steps: [
        'P(x) = 1 \\implies I(x) = e^{\\int 1 \\, dx} = e^x',
        'y(x) = e^{-x} \\int (e^x \\cdot e^x) \\, dx',
        'y(x) = e^{-x} (\\frac{1}{2} e^{2x} + C)'
      ], 
      result: 'y(x) = \\frac{1}{2}e^x + Ce^{-x}' 
    },
    applications: ['RC circuit transients', 'Newtonian cooling', 'Population dynamics'],
    tags: ['ode', 'differential equations', 'integrating factor']
  },
  {
    id: 'second-order-homogeneous-ode',
    subject: 'Differential Equations (ODE)',
    topic: 'Second-Order ODEs',
    subtopic: 'Constant Coefficients',
    name: '2nd Order Linear Homogeneous ODE',
    expression: 'a\\frac{d^2y}{dx^2} + b\\frac{dy}{dx} + cy = 0',
    description: 'Governs linear systems with constant coefficients. Solutions depend on the roots of the characteristic equation ar^2 + br + c = 0.',
    variables: [
      { symbol: 'a, b, c', definition: 'Constant coefficients' },
      { symbol: 'r', definition: 'Roots of characteristic equation' }
    ],
    siUnits: ['Problem Dependent'],
    example: { 
      given: 'y\'\' - 3y\' + 2y = 0', 
      find: 'General solution y(x)', 
      steps: [
        'Char eq: r^2 - 3r + 2 = 0',
        '(r-1)(r-2) = 0 \\implies r_1=1, r_2=2',
        'Distinct real roots: y(x) = C_1 e^{r_1 x} + C_2 e^{r_2 x}'
      ], 
      result: 'y(x) = C_1 e^x + C_2 e^{2x}' 
    },
    applications: ['Mass-spring-damper systems', 'RLC circuits', 'Pendulum motion'],
    tags: ['ode', 'second order', 'homogeneous', 'characteristic equation']
  },

  // Laplace Transforms
  {
    id: 'laplace-transform-def',
    subject: 'Calculus',
    topic: 'Integral Transforms',
    subtopic: 'Laplace Transform',
    name: 'Definition of Laplace Transform',
    expression: '\\mathcal{L}\\{f(t)\\} = F(s) = \\int_0^{\\infty} f(t) e^{-st} \\, dt',
    description: 'Transforms a function of time, f(t), into a function of a complex variable s. Crucial for solving linear ODEs and analyzing control systems.',
    variables: [
      { symbol: 'f(t)', definition: 'Time-domain function (defined for t \\ge 0)' },
      { symbol: 's', definition: 'Complex frequency variable (s = \\sigma + j\\omega)' },
      { symbol: 'F(s)', definition: 's-domain function' }
    ],
    siUnits: ['Depends on f(t)'],
    example: { 
      given: 'f(t) = e^{at}', 
      find: 'F(s)', 
      steps: [
        '\\int_0^{\\infty} e^{at} e^{-st} dt = \\int_0^{\\infty} e^{-(s-a)t} dt',
        '= \\left[ \\frac{-1}{s-a} e^{-(s-a)t} \\right]_0^{\\infty}',
        'Assuming s > a, the upper limit approaches 0'
      ], 
      result: 'F(s) = \\frac{1}{s-a}' 
    },
    applications: ['Control systems engineering', 'Transfer functions', 'Signal processing'],
    tags: ['laplace', 'transform', 'frequency domain', 'systems']
  }
];