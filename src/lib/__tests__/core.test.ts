import { describe, it, expect } from 'vitest';
import { solveCore } from '../coreSolve';
import { solveODE } from '../odeSolve';

const cases: [string, string][] = [
  ['A unity feedback system has G(s) = 10/(s(s+2)). Find the steady state error for a unit step input', 'ess = 0'],
  ['Find the steady state error for a unit ramp input with unity feedback and G(s) = 10/(s(s+2))', 'ess = 0.2'],
  ['Find the steady state error for a unit step input, unity feedback, G(s) = 8/(s^2 + 6s + 2)', 'ess = 0.2'],
  ['Find the range of K for stability of s^3 + 6s^2 + 8s + K = 0', '0 < K < 48'],
  ['Find the Nyquist rate of a signal with maximum frequency 4 kHz', 'Nyquist rate = 8000 Hz'],
  ['An AM signal has a carrier amplitude of 10 V and message amplitude of 5 V. Find the modulation index', 'm = 0.5'],
  ['An AM transmitter has carrier power 1 kW and modulation index 0.8. Find the total transmitted power', 'Pt = 1320 W, sideband power = 320 W'],
  ['An FM signal has frequency deviation 75 kHz and modulating frequency 15 kHz. Find the modulation index and bandwidth', 'β = 5, bandwidth = 180000 Hz'],
  ['Find the channel capacity of a channel with bandwidth 3 kHz and SNR 30 dB', 'C = 29901.7 bit/s'],
  ['Find the bit rate of PCM with sampling rate 8 kHz and 8 bits per sample', 'R = 64000 bit/s'],
  ['Find the ripple voltage of a full wave rectifier with load current 100 mA, C = 1000 uF, f = 50 Hz', 'Vr = 1 V peak-to-peak'],
  ['Find the DC output voltage of a half wave rectifier with peak input 10 V', 'Vdc = 3.1831 V'],
  ['A zener regulator has Vin = 12 V, Vz = 5.1 V, series resistance 220 ohm and load 1 kohm. Find the zener current', 'Iz = 26.2636 mA'],
  ['A 555 astable has R1 = 1 kohm, R2 = 10 kohm, C = 10 uF. Find the frequency and duty cycle', 'f = 6.86998 Hz, duty cycle = 52.381%'],
  ['A DC shunt motor is supplied at 220 V, armature current 20 A, armature resistance 0.5 ohm. Find the back emf', 'Eb = 210 V'],
  ['Find the resolution of a 10-bit ADC with a 5 V reference', 'Resolution = 4.88281 mV'],
  ['Find the wavelength of a radio signal at 100 MHz', 'Wavelength = 3 m'],
  ['Find the time constant of an RC circuit with R = 10 kohm and C = 100 uF', 'τ = 1 s'],
  ['A BJT has beta = 100 and base current 20 uA. Find the collector current and emitter current', 'Ic = 2 mA, Ie = 2.02 mA'],
  ['Find the power factor of a load drawing 4 kW and 3 kVAR', 'power factor = 0.8, S = 5000 VA'],
  ['A 4 pole, 50 Hz induction motor has a slip of 4%. Find the rotor speed and rotor frequency', 'Ns = 1500 rpm, rotor speed = 1440 rpm, slip = 4%, rotor frequency = 2 Hz'],
  ['Find the Laplace transform of e^(-2t) sin 3t', 'F(s) = 3/((s + 2)^2 + 9)'],
  ['Find the Laplace transform of e^(-t) cos 2t', 'F(s) = (s + 1)/((s + 1)^2 + 4)'],
  ['Find the Laplace transform of 5 cos 4t', 'F(s) = 5s/(s^2 + 16)'],
  ['Find the Laplace transform of t^2 e^(3t)', 'F(s) = 2/((s - 3)^3)'],
  ['Find the Laplace transform of t^3', 'F(s) = 6/s^4'],
  ['Find the step response of G(s) = 10/(s^2+3s+2)', 'y(t) = 5 - 10e^-t + 5e^-2t'],
  ['Find the unit impulse response of G(s) = 1/(s+3)', 'y(t) = e^-3t'],
  ['A synchronous generator has 6 poles and runs at 1000 rpm. Find the frequency', 'f = 50 Hz'],
  ['A transformer has output power 9 kW, iron loss 200 W and copper loss 300 W. Find the efficiency', 'Efficiency = 94.7368%'],
];
describe('core engines', () => {
  it.each(cases)('%s', (q, a) => expect(solveCore(q)?.answer).toBe(a));
  it('stays quiet when a value is missing or the case differs', () => {
    for (const q of ['Find the zener current if Vz = 5 V', 'Explain the Nyquist rate', 'Find the efficiency of a 10 kVA transformer at half load', 'Find the range of K for stability of 2s^3 + 6s^2 + 8s + K = 0', 'Find the range of K for stability of s^3 + 6s^2 + 8s + K + 2 = 0'])
      expect(solveCore(q), q).toBeNull();
  });
});

// each solution is put back into its own equation numerically
describe('forced differential equations', () => {
  const check = (q: string, a: number, b: number, c: number, f: (x: number) => number) => {
    const text = solveODE(q)!.answer.replace('y(x) = ', '');
    const js = text.replace(/e\^(-?[\d.]*)x/g, (_m, k) => `*E((${k === '' ? 1 : k === '-' ? -1 : k})*x)`)
      .replace(/(sin|cos)\(([\d.]*)x\)/g, (_m, fn, w) => `*${fn}(${w || 1}*x)`)
      .replace(/(\d)x/g, '$1*x').replace(/(^|[+\-(]\s*)\*/g, '$1').replace(/\)\*/g, ')*').replace(/(\))\s*(E|sin|cos)/g, '$1*$2');
    const y = new Function('x', 'const E=Math.exp,sin=Math.sin,cos=Math.cos; return ' + js) as (x: number) => number;
    const h = 1e-4;
    for (const x of [0.3, 1.1]) {
      const d1 = (y(x + h) - y(x - h)) / (2 * h), d2 = (y(x + h) - 2 * y(x) + y(x - h)) / (h * h);
      expect(a * d2 + b * d1 + c * y(x)).toBeCloseTo(f(x), 3);
    }
    return y;
  };
  it('straight line', () => expect(check("y' + 2y = 4x, y(0) = 1", 0, 1, 2, (x) => 4 * x)(0)).toBeCloseTo(1));
  it('exponential', () => expect(check("y'' + 3y' + 2y = 6e^(x), y(0)=0, y'(0)=0", 1, 3, 2, (x) => 6 * Math.exp(x))(0)).toBeCloseTo(0));
  it('sine', () => expect(check("y'' + 4y = sin x, y(0)=0, y'(0)=0", 1, 0, 4, Math.sin)(0)).toBeCloseTo(0));
  it('cosine with damping', () => check("y' + y = 2cos(3x), y(0)=0", 0, 1, 1, (x) => 2 * Math.cos(3 * x)));
  it('sine resonance', () => expect(solveODE("y'' + y = sin x, y(0)=0, y'(0)=0")!.answer).toBe('y(x) = 0.5sin(x) - 0.5xcos(x)'));
  it('exponential resonance', () => expect(solveODE("y' - y = e^x, y(0)=0")!.answer).toBe('y(x) = xe^x'));
});

import { leavesOut } from '../asksMore';
import { solveEngineering } from '../engSolve';
import { solvePhysics } from '../physSolve';

describe('older engines', () => {
  it('never reads an acceleration as a speed', () => {
    const r = solvePhysics('A 2 kg block accelerates at 3 m/s^2. Find the force and the power after 4 s');
    expect(r?.answer ?? '').not.toContain('u = -9');
  });
  it('lists zeros when asked', () => expect(solveEngineering('Find the zeros and poles of G(s) = (s+4)/(s^2+2s+5)')!.answer).toMatch(/^Zeros: -4\./));
  it('knows what was left out', () => {
    expect(leavesOut('Find the peak overshoot and rise time', '%OS = 16.3%, tp = 0.36 s')).toBe(true);
    expect(leavesOut('Find the input impedance of the line', 'Γ = 0.3333, VSWR = 2')).toBe(true);
    expect(leavesOut('Find the poles of G(s)', 'Stable. Poles: -1')).toBe(false);
  });
});
