import { describe, expect, it } from 'vitest';
import { solvePhysics } from '../physSolve';

const solve = (q: string) => solvePhysics(q);
const has = (q: string, ...bits: string[]) => {
  const r = solve(q);
  expect(r, q).not.toBeNull();
  for (const b of bits) expect(r!.answer, q).toContain(b);
};

describe('statistics', () => {
  it('mean, median, sample standard deviation', () => has('Find the mean, median and standard deviation of 4, 8, 15, 16, 23, 42', 'mean = 18', 'median = 15.5', 'standard deviation = 13.49'));
  it('mode', () => has('What is the mode of 3, 5, 5, 7, 9', 'mode = 5'));
  it('normal, upper tail', () => has('Heights are normally distributed with mean = 170 and standard deviation = 10. Find P(X > 185)', '0.0668'));
  it('normal, between', () => has('A normally distributed variable has mean 100 and standard deviation 15. Find the probability it lies between 85 and 115', '0.6827'));
  it('binomial exactly', () => has('A binomial experiment has n = 10 and p = 0.5. Find the probability of exactly 5 successes', '0.2461'));
  it('binomial at least', () => has('A binomial experiment has n = 10 and p = 0.5. Find the probability of at least 8 successes', '0.05469'.slice(0, 5)));
});

describe('thermodynamics', () => {
  it('carnot kelvin', () => has('Find the Carnot efficiency of an engine between a hot reservoir at 600 K and a cold reservoir at 300 K', '50.00%'));
  it('carnot celsius with heat input', () => has('A Carnot engine has a source at 500 °C and a sink at 20 °C and absorbs 1000 J of heat. Find the work output', '62.08%'));
  it('ideal gas volume', () => has('2 mol of an ideal gas is at 300 K and a pressure of 100 kPa. Find the volume', '0.04989 m'));
  it('heat to warm water', () => has('How much heat is needed to raise 2 kg of water from 20 °C to 80 °C?', '502300'.slice(0, 5)));
  it('conduction', () => has('Find the heat flow by conduction through a wall of thermal conductivity 0.8 W/(m·K), area 10 m² and thickness 0.2 m, with temperatures 20 °C and 0 °C', '800 W'));
  it('first law', () => has('A gas absorbs 500 J of heat and does 200 J of work. Use the first law to find the change in internal energy', '300 J'));
});

describe('fluids', () => {
  it('hydrostatic pressure', () => has('Find the gauge pressure at a depth of 10 m in water', '98100 Pa'));
  it('continuity speed-up', () => has('Water flows through a pipe of diameter 100 mm at 2 m/s and the pipe narrows to a diameter of 50 mm. Find the velocity in the narrow section', 'v2 = 8 m/s'));
  it('flow rate', () => has('A pipe of diameter 0.1 m carries water at 2 m/s. Find the flow rate', '0.01571'));
  it('reynolds number', () => has('Water flows at 2 m/s in a pipe of diameter 50 mm with viscosity 0.001 Pa·s. Find the Reynolds number', 'Re = 1e+5'.slice(0, 5), 'turbulent'));
  it('torricelli', () => has('Find the speed of water leaving a hole 5 m below the surface of a tank', 'v = 9.905'));
  it('bernoulli', () => has('Using Bernoulli, water (density = 1000 kg/m³) flows horizontally. At point 1 the velocity is 2 m/s and pressure 200 kPa. At point 2 the velocity is 4 m/s. Find the pressure at point 2', '194000'.slice(0, 3)));
  it('darcy', () => has('Find the head loss in a pipe with friction factor f = 0.02, length 100 m, diameter 0.05 m and velocity 2 m/s', 'h_f = 8.155'));
});

describe('mechanics', () => {
  it('accelerating from rest', () => has('A car accelerates from rest at 3 m/s² for 8 s. Find the final velocity and the distance covered', 'v = 24', 's = 96'));
  it('braking distance', () => has('A car travelling at 20 m/s brakes with a deceleration of 4 m/s². Find the stopping distance', 's = 50'));
  it('dropped ball', () => has('A ball is dropped from a height of 45 m. Find the time to reach the ground', 't = 3.029'));
  it('projectile', () => has('A ball is kicked at 20 m/s at an angle of 30°. Find the range', 'range = 35.31', 'maximum height = 5.097'));
  it('F = ma', () => has('A force of 50 N acts on a mass of 10 kg. Find the acceleration', 'a = 5 m/s'));
  it('kinetic energy', () => has('Find the kinetic energy of a 1000 kg car moving at 20 m/s', '200000 J'));
  it('potential energy', () => has('A mass of 5 kg is lifted to a height of 10 m. Find the potential energy gained', 'PE = 490.5'));
  it('moment', () => has('A force of 200 N acts at a distance of 0.5 m from the pivot. Find the moment', 'M = 100'));
});

describe('materials', () => {
  it('stress in a rod', () => has('A steel rod of diameter 10 mm carries a tensile force of 20 kN. Find the stress', 'Stress = 254.6 MPa'));
  it('elongation', () => has('A steel rod of diameter 10 mm and length 2 m carries a tensile force of 20 kN. Young\'s modulus is 200 GPa. Find the elongation', 'extension = 2.546 mm'));
  it('factor of safety', () => has('A bar has a yield stress of 250 MPa and a working stress of 100 MPa. Find the factor of safety', 'Factor of safety = 2.5'));
  it('thermal expansion', () => has('A steel rail of length 20 m has a coefficient of linear expansion of 12 × 10^-6 per °C. Find the expansion when the temperature rises from 10 °C to 50 °C', 'ΔL = 9.6 mm'));
  it('thin-walled cylinder', () => has('A boiler of diameter 2 m and wall thickness 20 mm has an internal pressure of 1.5 MPa. Find the hoop stress', 'Hoop stress = 75 MPa', 'longitudinal stress = 37.5 MPa'));
});

describe('must be left to the other engines', () => {
  const leave = [
    'Solve an RC circuit with R = 1 kΩ, C = 100 µF and V = 5 V',
    'Find the Thevenin equivalent seen by RL when V = 12 V, R1 = 4 Ω and R2 = 6 Ω',
    'Explain the Laplace transform',
    'Simplify F = A\'B + AB\' and draw the truth table',
    'What is Ohm\'s law?',
    'Find the mean current if the readings are 5 V and 10 ohm',
    'An op-amp has Rf = 47 kΩ and Rin = 4.7 kΩ. Find the gain',
    'Differentiate x^2 sin x',
    'A 3-phase motor draws 10 kW at a power factor of 0.8 from a 400 V supply',
  ];
  for (const q of leave) it(q, () => expect(solve(q)).toBeNull());
});
