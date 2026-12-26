import { describe, expect, it } from 'vitest';
import { looksLikeTheory } from '../queryKind';

describe('theory or calculation', () => {
  const theory = [
    'Explain the Laplace transform', 'What is a differential equation?', 'Define the Fourier transform and its properties', 'State the sampling theorem',
    'Why does a diode conduct only in one direction?', 'How does a transformer work?', 'Compare BJT and MOSFET', 'What is the Nyquist criterion',
    'Derive the transfer function of an RC low pass filter', 'Prove that the Laplace transform of e^at is 1/(s-a)', 'Briefly explain what a Q factor is',
    'Tell me about transmission lines', 'Is a capacitor open circuit at DC?', 'State Kirchhoff\'s second law', 'Explain the 555 timer', 'What are the 3 types of differential equations',
  ];
  const problems = [
    'Find the Laplace transform of t e^{-2t}', 'What is the Laplace transform of sin(3t)?', 'What is the mean of 4, 8, 15?',
    'What is the power dissipated in a 10 ohm resistor carrying 2 A', 'What is the stress in a rod of diameter 10 mm under 20 kN',
    'Solve dy/dx = 2y', 'Calculate the energy of x(t)=e^{-t}u(t)', 'What is the current when V = 5 V and R = 1 kΩ?', 'Is the system stable if K = 5?',
    'What is the derivative of x^2 sin x', 'Evaluate the integral of 1/(1+x^2) from 0 to 1', 'How much heat is needed to warm 2 kg of water by 30 °C?',
  ];
  for (const q of theory) it(`theory: ${q}`, () => expect(looksLikeTheory(q)).toBe(true));
  for (const q of problems) it(`problem: ${q}`, () => expect(looksLikeTheory(q)).toBe(false));
});
