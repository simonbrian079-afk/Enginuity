import { describe, it, expect } from 'vitest';
import { solveBasics } from '../basicSolve';
import { solveEM } from '../emSolve';
import { solveEngineering } from '../engSolve';

const cases: [string, string][] = [
  ['Three resistors of 10 ohm, 20 ohm and 30 ohm are connected in series across 120 V. Find the current', 'Req = 60 Ω, I = 2 A'],
  ['Two resistors 6 ohm and 3 ohm are connected in parallel. Find the equivalent resistance', 'Req = 2 Ω'],
  ['A voltage divider has R1 = 10 kohm and R2 = 5 kohm with Vin = 15 V. Find the output voltage across R2', 'Vout = 5 V'],
  ['Find the energy stored in a 100 uF capacitor charged to 50 V', 'W = 0.125 J'],
  ['Find the energy stored in a 2 H inductor carrying 3 A', 'W = 9 J'],
  ['A 230 V 50 Hz supply feeds a 100 mH inductor. Find the inductive reactance and current', 'XL = 31.4159 Ω, I = 7.32113 A'],
  ['Find the capacitive reactance of a 10 uF capacitor at 50 Hz', 'XC = 318.31 Ω'],
  ['A series RL circuit has R = 30 ohm and XL = 40 ohm across 250 V. Find the current, power factor and power', 'Z = 50 Ω, I = 5 A, pf = 0.6, P = 750 W'],
  ['A voltage is v(t) = 325 sin(314t). Find the rms value and frequency', 'rms = 229.81, f = 49.9747 Hz'],
  ['Find the power dissipated in a 100 ohm resistor carrying 0.5 A', 'P = 25 W'],
  ['What is the maximum power transferred from a source of 20 V with internal resistance 5 ohm', 'RL = 5 Ω, Pmax = 20 W'],
  ['A transformer is rated 10 kVA, 2200/220 V. Find the full load primary and secondary currents', 'I1 = 4.54545 A, I2 = 45.4545 A'],
  ['A DC series motor draws 30 A from 240 V with armature and field resistance totalling 0.8 ohm. Find the back emf', 'Eb = 216 V'],
  ['A DC generator has 4 poles, 500 conductors, flux 20 mWb, speed 1200 rpm, lap wound. Find the generated emf', 'E = 200 V'],
  ['Find the gain in dB for a voltage gain of 100', 'Gain = 40 dB'],
  ['A signal has power 10 mW. Express it in dBm', 'P = 10 dBm'],
  ['An amplifier has open loop gain 1000 and feedback factor 0.01. Find the closed loop gain', 'Af = 90.9091'],
  ['Find the resolution of an 8 bit DAC with full scale 10 V', 'Resolution = 39.2157 mV'],
  ['A half wave dipole operates at 150 MHz. Find its length', 'Length = 1 m'],
  ['Find the characteristic impedance of a lossless line with L = 250 nH/m and C = 100 pF/m', 'Z0 = 50 Ω'],
];
describe('basic engines', () => {
  it.each(cases)('%s', (q, a) => expect(solveBasics(q)?.answer).toBe(a));
  it('stays quiet when unsure', () => {
    for (const q of ['Three resistors 10 ohm and 20 ohm in series, find Req', 'Resistors of 10 ohm and 20 ohm in series with 5 ohm in parallel', 'Find the energy stored in two capacitors in series 10 uF 20 uF at 50 V', 'Find the rms value of v(t) = 10 sin(100 pi t)', 'Find the current through the resistors'])
      expect(solveBasics(q), q).toBeNull();
  });
});
describe('no half answers', () => {
  it.each([
    'Three resistors of 10 ohm, 20 ohm and 30 ohm are connected in parallel across 60 V. Find the power dissipated in each',
    'A series RL circuit has R = 30 ohm and XL = 40 ohm across 250 V. Find the reactive power',
    'Find the energy stored in a 100 uF capacitor charged to 50 V after it is disconnected and connected to another capacitor',
    'A 230 V 50 Hz supply feeds a 100 mH inductor. Find the inductive reactance, current and instantaneous current equation',
    'A transformer is rated 10 kVA, 2200/220 V. Find the full load secondary current and the output power',
  ])('%s', (q) => expect(solveBasics(q)).toBeNull());
});
describe('fixed answers', () => {
  it('load after "terminated in" gives a positive reflection coefficient', () => {
    expect(solveEM('Find the reflection coefficient and VSWR for a 50 ohm line terminated in 100 ohm')!.answer).toMatch(/Γ = 0\.3333, VSWR = 2/);
    expect(solveEM('Find the reflection coefficient of a load of 25 ohm on a 50 ohm line')!.answer).toMatch(/Γ = -0\.3333/);
  });
  it('states damping when asked', () => expect(solveEngineering('Find the damping ratio and natural frequency of G(s) = 25/(s^2+6s+25)')!.answer).toMatch(/^zeta = 0\.6, wn = 5 rad\/s/));
  it('power factor correction in exam wording', () => expect(solveEM('A load of 10 kW at 0.6 power factor lagging is to be corrected to 0.95 at 415 V 50 Hz. Find the capacitor kVAR')?.answer).toMatch(/Qc = 10\.05/));
});
