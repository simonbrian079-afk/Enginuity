
import { buildCircuitModel } from '../src/lib/circuitModel';
import { solveFromModel, isUnsolved } from '../src/lib/solver';

const tests = [
  {
    name: 'Cubic with one real root and a complex pair',
    query: 'Solve for x: x^3 + 3x + 2 = 0',
    expected: ['-0.596071638', '0.298035819', '1.80733949'],
  },
  {
    name: 'Cubic with three distinct real roots',
    query: 'Solve for x: x^3 - 6x^2 + 11x - 6 = 0',
    expected: ['x = 1', 'x = 2', 'x = 3'],
  },
  {
    name: 'Cubic with a repeated root',
    query: 'Solve for x: x^3 - 3x + 2 = 0',
    expected: ['x = -2', 'x = 1', 'multiplicity 2'],
  },
  {
    name: 'Cubic with a triple root',
    query: 'Solve for x: x^3 - 3x^2 + 3x - 1 = 0',
    expected: ['x = 1', 'multiplicity 3'],
  },
  {
    name: 'Cubic with Unicode superscript',
    query: 'Solve for x: x³ + 3x + 2 = 0',
    expected: ['-0.596071638', '0.298035819', '1.80733949'],
  },
];

let failures = 0;

for (const test of tests) {
  const model = buildCircuitModel(test.query, 'text');
  const result = solveFromModel(model);
  const output = [
    result.answer ?? '',
    result.interpretation ?? '',
    result.formula ?? '',
    ...(result.steps ?? []),
    result.insight ?? '',
  ].join('\n');

  const missing = test.expected.filter(
    value => !output.toLowerCase().includes(value.toLowerCase()),
  );

  const passed = !isUnsolved(result) && missing.length === 0;

  console.log(
    `${passed ? 'PASS' : 'FAIL'} — ${test.name}`,
  );

  if (!passed) {
    failures++;
    console.log('  Answer:', result.answer);
    console.log('  Missing:', missing.join(', ') || 'Solver returned Unsolved');
  }
}

console.log(`\n${tests.length - failures}/${tests.length} cubic tests passed.`);

if (failures > 0) {
  throw new Error(`${failures} cubic regression test(s) failed.`);
}
