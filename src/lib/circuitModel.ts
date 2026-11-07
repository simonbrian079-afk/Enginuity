// Central data structure — every solve starts here
export type CircuitType =
  | 'dc_series'
  | 'dc_parallel'
  | 'voltage_divider'
  | 'current_divider'
  | 'rc_charging'
  | 'rc_discharging'
  | 'rl_circuit'
  | 'power_analysis'
  | 'engineering_math'
  | 'theory'
  | 'unknown';

export interface Component {
  id: string;
  type: 'resistor' | 'capacitor' | 'inductor' | 'voltage_source' | 'current_source' | 'unknown';
  value: number;
  unit: string;
  label: string;
}

/** A connection point in the circuit. Node '0' is reserved for reference ground. */
export interface CircuitNode {
  id: string;
  label?: string;
  isGround?: boolean;
}

/** The two electrical terminals of a component, represented by node IDs. */
export interface ComponentConnection {
  componentId: string;
  from: string;
  to: string;
}

/** Circuit connectivity extracted from an explicit description or a circuit diagram. */
export interface CircuitGraph {
  nodes: CircuitNode[];
  connections: ComponentConnection[];
  /** True only when the topology is actually known, not guessed from component values. */
  topologyKnown: boolean;
  validationErrors: string[];
}

export interface CircuitModel {
  id: string;
  circuitType: CircuitType;
  configuration: 'series' | 'parallel' | 'mixed' | 'unknown';
  components: Component[];
  sourceVoltage: number | null;
  sourceCurrent: number | null;
  frequency: number | null;
  domain: 'DC' | 'AC' | 'transient' | 'math';
  rawQuery: string;
  confidence: number;
  source: 'text' | 'image';
  parseError: string | null;
  /** Optional so existing model builders remain backward-compatible. */
  graph?: CircuitGraph;
  mathDomain?: string;
}

// ── Synonym normalization ────────────────────────────────────────────────────

function normalizeSynonyms(text: string): string {
  return text
    // Voltage sources
    .replace(/\b(battery|batteries|supply|source)\s+(of\s+)?(\d+\.?\d*)\s*(v|volt|volts)/gi, 'V=$3$4')
    .replace(/\b(voltage\s+source)\s+(of\s+)?(\d+\.?\d*)\s*(v|volt|volts)/gi, 'V=$3$4')
    // Resistor synonyms
    .replace(/\b(resistance|load\s+resistor|load\s+resistance)\b/gi, 'resistor')
    .replace(/\bresistances\b/gi, 'resistors')
    // Capacitor synonyms
    .replace(/\b(capacitance)\b/gi, 'capacitor')
    .replace(/\bcapacitances\b/gi, 'capacitors')
    // Inductor synonyms
    .replace(/\b(inductance)\b/gi, 'inductor')
    .replace(/\binductances\b/gi, 'inductors')
    // Current synonyms
    .replace(/\b(circuit\s+current|branch\s+current)\b/gi, 'current')
    // Series - preserve "connected in series" for keyword detection
    .replace(/\bconnected\s+in\s+series\b/gi, 'connected in series')
    // Parallel - preserve "connected in parallel" for keyword detection
    .replace(/\bconnected\s+in\s+parallel\b/gi, 'connected in parallel')
    // "divider" context
    .replace(/\bvoltage\s+divider\b/gi, 'voltage divider')
    .replace(/\bpotential\s+divider\b/gi, 'voltage divider');
}

// ── Unit normalization ─────────────────────────────────────────────────────

const UNIT_NORMALIZATION: [RegExp, string][] = [
  [/\bohms?\b/gi, 'Ω'],
  [/\bvolts?\b/gi, 'V'],
  [/\bamp(?:s|eres?)?\b/gi, 'A'],
  [/\b(kilo[-\s]?ohm|kohms?)\b/gi, 'kΩ'],
  [/\bmilli[-\s]?henry\b/gi, 'mH'],
  [/\bmicrofarad\b/gi, 'µF'],
  [/\b([\d\.]+)\s*uF\b/gi, '$1µF'],
  [/\b([\d\.]+)\s*uf\b/gi, '$1µF'],
  [/\b([\d\.]+)\s*uh\b/gi, '$1µH'],
  [/\b([\d\.]+)\s*mh\b/gi, '$1mH'],
  [/\b([\d\.]+)\s*kh\b/gi, '$1kH'],
];

function normalizeUnits(text: string): string {
  let t = text;
  for (const [re, repl] of UNIT_NORMALIZATION) {
    t = t.replace(re, repl);
  }
  return t;
}

// ── Prefix map ─────────────────────────────────────────────────────────────

const PREFIXES: [string, number][] = [
  ['meg', 1e6], ['m', 1e-3], ['k', 1e3], ['u', 1e-6], ['µ', 1e-6],
  ['n', 1e-9], ['p', 1e-12],
];

function applyPrefix(num: number, suffix: string): number {
  const s = suffix.toLowerCase();
  for (const [p, mult] of PREFIXES) {
    if (s.startsWith(p)) return num * mult;
  }
  return num;
}

// ── Low-level value extractor ─────────────────────────────────────────────

interface RawComponent {
  id: string;
  type: 'resistor' | 'capacitor' | 'inductor' | 'voltage_source' | 'current_source';
  value: number;
  raw: string;
}

// Match patterns like: 12V, 12 V, 12volt, 12 volts, 12v, 4Ω, 4 ohm, 4ohms, 1kΩ, 1k, 100µF, 100uF, 10mH
// Note: use (?![\w]) instead of \b because Greek Ω/µ are not \w characters in JS
const VALUE_RE = /\b(\d+\.?\d*)\s*(kv|mv|v|kΩ|mΩ|Ω|µF|uF|nF|pF|mH|µH|uH|kH|mA|A|kW|mW|W|kHz|MHz|Hz|GHz)(?![\w])/gi;

// Match R1=10, C1=100µF style explicit labels
const LABELED_RE = /\b(R|C|L|V|I)(\d+)\s*[=:\s]+\s*(\d+\.?\d*)\s*(kv|mv|v|kΩ|mΩ|Ω|µF|uF|nF|pF|mH|µH|uH|kH|mA|A|kW|mW|W|kHz|MHz|Hz|GHz)?(?![\w])/gi;

function classifyUnit(unit: string): { type: RawComponent['type']; scale: number; displayUnit: string } | null {
  // Do NOT lower-case Ω and µ to avoid Greek letter normalization issues
  const u = unit.replace(/\s/g, '').replace(/Ω/g, 'ohm').replace(/µ/g, 'u');
  const uu = u.toLowerCase();
  // Voltage
  if (/^(kv|mv|v)$/.test(uu)) {
    const scale = uu.startsWith('kv') ? 1e3 : uu.startsWith('mv') ? 1e-3 : 1;
    return { type: 'voltage_source', scale, displayUnit: 'V' };
  }
  // Resistance
  if (/^(kohm|mohm|ohm)$/.test(uu)) {
    if (uu === 'mohm') return { type: 'resistor', scale: 1e-3, displayUnit: 'Ω' };
    if (uu.startsWith('k')) return { type: 'resistor', scale: 1e3, displayUnit: 'Ω' };
    return { type: 'resistor', scale: 1, displayUnit: 'Ω' };
  }
  // Capacitance
  if (/^(uf|nf|pf)$/.test(uu)) {
    if (uu === 'pf') return { type: 'capacitor', scale: 1e-12, displayUnit: 'F' };
    if (uu === 'nf') return { type: 'capacitor', scale: 1e-9, displayUnit: 'F' };
    if (uu === 'uf') return { type: 'capacitor', scale: 1e-6, displayUnit: 'F' };
    return { type: 'capacitor', scale: 1, displayUnit: 'F' };
  }
  // Inductance
  if (/^(mh|uh|kh)$/.test(uu)) {
    if (uu === 'kh') return { type: 'inductor', scale: 1e3, displayUnit: 'H' };
    if (uu === 'mh') return { type: 'inductor', scale: 1e-3, displayUnit: 'H' };
    if (uu === 'uh') return { type: 'inductor', scale: 1e-6, displayUnit: 'H' };
    return { type: 'inductor', scale: 1, displayUnit: 'H' };
  }
  // Current
  if (/^(ma|a)$/.test(uu)) {
    const scale = uu === 'ma' ? 1e-3 : 1;
    return { type: 'current_source', scale, displayUnit: 'A' };
  }
  return null;
}

function formatLabel(value: number, unit: string): string {
  if (unit === 'Ω') {
    if (value >= 1e6) return `${(value / 1e6).toFixed(0)} MΩ`;
    if (value >= 1e3) return `${(value / 1e3).toFixed(0)} kΩ`;
    if (value < 1) return `${(value * 1e3).toFixed(0)} mΩ`;
    return `${value} Ω`;
  }
  if (unit === 'F') {
    if (value >= 1) return `${value} F`;
    if (value >= 1e-3) return `${(value * 1e3).toFixed(0)} mF`;
    if (value >= 1e-6) return `${(value * 1e6).toFixed(0)} µF`;
    if (value >= 1e-9) return `${(value * 1e9).toFixed(0)} nF`;
    return `${(value * 1e12).toFixed(0)} pF`;
  }
  if (unit === 'H') {
    if (value >= 1) return `${value} H`;
    if (value >= 1e-3) return `${(value * 1e3).toFixed(0)} mH`;
    if (value >= 1e-6) return `${(value * 1e6).toFixed(0)} µH`;
    return `${value} H`;
  }
  if (unit === 'V') {
    if (value >= 1e3) return `${(value / 1e3).toFixed(0)} kV`;
    if (value < 1) return `${(value * 1e3).toFixed(0)} mV`;
    return `${value} V`;
  }
  if (unit === 'A') {
    if (value >= 1) return `${value} A`;
    return `${(value * 1e3).toFixed(0)} mA`;
  }
  return `${value} ${unit}`;
}

function uid() {
  return Math.random().toString(36).slice(2, 8);
}

// ── Domain detection ─────────────────────────────────────────────────────────

function detectDomain(text: string): 'circuit' | 'math' | 'theory' | 'physics' | 'signals' | 'control' | 'power' {
  const t = text.toLowerCase();

  // Theory questions - must be detected FIRST before math
  // These are conceptual questions asking for explanations/definitions
  const theoryPatterns = [
    /\bwhat is\s+(a|an|the)?\s+\w+/,
    /\bexplain\s+/,
    /\bdefine\s+/,
    /\bdefinition\s+of\s+/,
    /\bdescribe\s+/,
    /\bhow does\s+/,
    /\bwhy does\s+/,
  ];
  const theoryKeywords = [
    'what is ohm', "what is ohm's law", 'what is kirchhoff', 'what is a capacitor',
    'what is an inductor', 'what is a resistor', 'what is impedance',
    'what is reactance', 'what is power factor', 'what is resonance',
    'explain ohm', 'explain kirchhoff', 'explain capacitor', 'explain inductor',
    'explain resistor', 'explain impedance', 'explain reactance', 'explain resonance',
    'explain laplace', 'explain fourier', 'explain differential equation',
    'what is laplace', 'what is fourier', 'what is a differential equation',
    'what is a second-order', 'what is a first-order',
  ];

  // Check for theory patterns first
  if (theoryPatterns.some(p => p.test(t)) || theoryKeywords.some(k => t.includes(k))) {
    // But make sure it's not actually a numerical problem
    const hasEquation = /[yY]''|[yY]'|=\s*\d+/.test(text);
    const hasValues = /\d+\.?\d*\s*(Ω|ohm|V|volt|F|µF|uF|H|mH|A|amp)/i.test(text);
    const hasSolveRequest = /\bsolve\b/.test(t) && !/\bhow\b/.test(t);
    if (!hasEquation && !hasValues && !hasSolveRequest) {
      return 'theory';
    }
  }

  // Circuit-specific keywords
  const circuitKeywords = [
    'circuit', 'resistor', 'capacitor', 'inductor', 'voltage', 'current',
    'ohm', 'kirchhoff', 'series', 'parallel', 'divider', 'node', 'mesh',
    'thevenin', 'norton', 'superposition', 'rc circuit', 'rl circuit', 'rlc',
    'transient', 'dc', 'ac', 'impedance', 'admittance',
  ];

  // Math - numerical/analytical problems
  const mathProblemKeywords = [
    'differential equation', "y''", "y'", 'integrate', 'integral',
    'derivative', 'calculus', 'matrix', 'eigenvalue', 'linear algebra',
    'solve the equation', 'solve y', 'find x', 'evaluate',
  ];

  // Math theory/concept questions (should be theory, not math problems)
  const mathTheoryKeywords = [
    'what is laplace', 'explain laplace', 'what is fourier', 'explain fourier',
    'what is a transform', 'explain transform', 'what is differentiation',
    'what is integration', 'what is a matrix', 'what is an eigenvalue',
  ];

  const physicsKeywords = [
    'force', 'velocity', 'acceleration', 'mass', 'momentum', 'energy',
    'newton', 'kinetic', 'potential', 'work', 'torque', 'kinematics',
  ];
  const signalsKeywords = [
    'signal', 'bode', 'nyquist', 'transfer function', 'frequency response',
    'impulse response', 'step response', 'filter', 'low pass', 'high pass',
  ];
  const controlKeywords = [
    'control system', 'feedback', 'pid', 'proportional', 'stability',
    'root locus', 'state space', 'observability', 'controllability',
  ];
  const powerKeywords = [
    'three phase', '3-phase', 'transformer', 'induction motor', 'synchronous',
    'power factor', 'grid', 'transmission', 'distribution', 'per unit',
  ];

  // Check math theory (explanation questions) - route to theory NOT math
  if (mathTheoryKeywords.some(k => t.includes(k))) {
    return 'theory';
  }

  // Math problems - must have actual problem indicators
  if (mathProblemKeywords.some(k => t.includes(k))) {
    const hasEquationSyntax = /[yY]''|=.*[xy]\b/.test(text);
    const hasNumericalProblem = /\d+/.test(text) && (hasEquationSyntax || t.includes('solve'));
    if (hasNumericalProblem) return 'math';
    // If it's asking about math concepts, it's theory
    if (t.includes('what is') || t.includes('explain') || t.includes('define')) {
      return 'theory';
    }
    return 'math';
  }

  if (powerKeywords.some(k => t.includes(k))) return 'power';
  if (controlKeywords.some(k => t.includes(k))) return 'control';
  if (signalsKeywords.some(k => t.includes(k))) return 'signals';
  if (physicsKeywords.some(k => t.includes(k))) return 'physics';

  // Circuit detection - must have circuit values or circuit keywords
  const hasCircuitValues = /\b\d+\.?\d*\s*(?:Ω|ohm|V|volt|F|µF|uF|H|mH|A|amp)(?:\s|[^a-zA-Z0-9]|$)/i.test(t);
  // AC/DC are acronyms; whole-word matching prevents 'Laplace' from matching 'AC'.
  if (hasCircuitValues || circuitKeywords.some(k => k === 'ac' || k === 'dc' ? new RegExp(`\\b${k}\\b`, 'i').test(t) : t.includes(k))) return 'circuit';

  // Default to theory for explanation-style questions
  if (t.includes('what is') || t.includes('explain') || t.includes('define')) {
    return 'theory';
  }

  return 'math';
}

// ── Extract raw components from natural language ───────────────────────────

function extractRawComponents(text: string): RawComponent[] {
  const results: RawComponent[] = [];
  const usedRanges: [number, number][] = [];
  const rCounters: Record<string, number> = { resistor: 0, capacitor: 0, inductor: 0, voltage_source: 0, current_source: 0 };

  function nextId(type: RawComponent['type']): string {
    const prefix: Record<string, string> = {
      resistor: 'R', capacitor: 'C', inductor: 'L', voltage_source: 'V', current_source: 'I',
    };
    rCounters[type]++;
    return `${prefix[type]}${rCounters[type]}`;
  }

  function overlaps(start: number, end: number): boolean {
    return usedRanges.some(([s, e]) => start < e && end > s);
  }

  function addComp(type: RawComponent['type'], value: number, raw: string, start: number, end: number, explicitId?: string) {
    if (overlaps(start, end)) return;
    const id = explicitId || nextId(type);
    results.push({ id, type, value, raw });
    usedRanges.push([start, end]);
  }

  // 1. Extract explicitly labeled components (R1=10kΩ, V2=12V, etc.)
  const labeled = [...text.matchAll(LABELED_RE)];
  for (const m of labeled) {
    const compTypeChar = m[1].toUpperCase();
    const index = m[2];
    const num = parseFloat(m[3]);
    const unitStr = m[4] || '';
    const start = m.index!;
    const end = start + m[0].length;

    let type: RawComponent['type'];
    if (compTypeChar === 'R') type = 'resistor';
    else if (compTypeChar === 'C') type = 'capacitor';
    else if (compTypeChar === 'L') type = 'inductor';
    else if (compTypeChar === 'V') type = 'voltage_source';
    else type = 'current_source';

    const info = unitStr ? classifyUnit(unitStr) : inferUnitFromType(type);
    if (!info) continue;

    const value = num * info.scale;
    addComp(type, value, m[0], start, end, `${compTypeChar}${index}`);
  }

  // 2. Extract grouped components FIRST: "two resistors 10Ω and 5Ω", "three resistors 10, 20 and 30Ω"
  const groupedPattern = /\b(two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(resistor|resistors|capacitor|capacitors|inductor|inductors)\s+((?:of\s+)?\d+\.?\d*\s*(?:Ω|kΩ|mΩ|µF|uF|nF|pF|mH|µH|uH|kH|V)?(?:[\s,]*(?:and|,)\s*\d+\.?\d*\s*(?:Ω|kΩ|mΩ|µF|uF|nF|pF|mH|µH|uH|kH|V)?)+)/gi;
  const groupedMatches = [...text.matchAll(groupedPattern)];
  for (const m of groupedMatches) {
    const kind = m[2].toLowerCase().replace(/s$/, '');
    const valuesBlock = m[3];
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;

    let type: RawComponent['type'];
    if (kind === 'resistor') type = 'resistor';
    else if (kind === 'capacitor') type = 'capacitor';
    else if (kind === 'inductor') type = 'inductor';
    else continue;

    const valPattern = /(\d+\.?\d*)\s*(Ω|kΩ|mΩ|µF|uF|nF|pF|mH|µH|uH|kH|V)/gi;
    const valMatches = [...valuesBlock.matchAll(valPattern)];
    if (valMatches.length === 0) continue;

    for (const vm of valMatches) {
      const num = parseFloat(vm[1]);
      const unitStr = vm[2];
      const info = classifyUnit(unitStr);
      if (!info) continue;
      const value = num * info.scale;
      const id = nextId(type);
      results.push({ id, type, value, raw: vm[0] });
    }
    usedRanges.push([start, end]);
  }

  // 3. Extract values with explicit units (12V, 4Ω, 100µF, etc.) — skip grouped ranges
  const values = [...text.matchAll(VALUE_RE)];
  for (const m of values) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;

    const num = parseFloat(m[1]);
    const unitStr = m[2];
    const info = classifyUnit(unitStr);
    if (!info) continue;

    const value = num * info.scale;
    addComp(info.type, value, m[0], start, end);
  }

  // 4. Extract "X of Y <unit>" patterns: "resistor of 10 ohm", "capacitor of 100uF"
  const ofPattern = /\b(resistor|capacitor|inductor|battery|source|supply)\s+of\s+(\d+\.?\d*)\s*(Ω|kΩ|mΩ|µF|uF|nF|pF|mH|µH|uH|kH|V)?/gi;
  const ofMatches = [...text.matchAll(ofPattern)];
  for (const m of ofMatches) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;

    const kind = m[1].toLowerCase();
    const num = parseFloat(m[2]);
    const unitStr = m[3] || '';
    let type: RawComponent['type'];
    if (kind === 'resistor') type = 'resistor';
    else if (kind === 'capacitor') type = 'capacitor';
    else if (kind === 'inductor') type = 'inductor';
    else type = 'voltage_source';

    const info = unitStr ? classifyUnit(unitStr) : inferUnitFromType(type);
    if (!info) continue;

    const value = num * info.scale;
    addComp(type, value, m[0], start, end);
  }

  // 5. Extract natural language patterns: "a 12 volt battery", "a 4 ohm resistor"
  const descPattern = /\b(a|an|one|two|three|four|five|six|\d+)\s+(\d+\.?\d*)\s*(volt|v|ohm|Ω|kΩ|mΩ|farad|µF|uF|henry|mH|µH|uH|amp|a|mA)\b/gi;
  const descMatches = [...text.matchAll(descPattern)];
  for (const m of descMatches) {
    const num = parseFloat(m[2]);
    const unitStr = m[3];
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;

    const info = classifyUnit(unitStr);
    if (!info) continue;

    const value = num * info.scale;
    addComp(info.type, value, m[0], start, end);
  }

  // 6. Extract "battery/supply/source of X V" or "X V source/battery/supply"
  const sourcePattern = /\b(\d+\.?\d*)\s*(V|volt|volts)\s+(source|battery|supply)\b/gi;
  const sourceMatches = [...text.matchAll(sourcePattern)];
  for (const m of sourceMatches) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const num = parseFloat(m[1]);
    addComp('voltage_source', num, m[0], start, end);
  }

  // 7. Extract "with X V" / "supplied by X V" / "connected to X V"
  const withVPattern = /\b(?:with|supplied by|connected to|across)\s+(\d+\.?\d*)\s*(V|volt|volts)\b/gi;
  const withVMatches = [...text.matchAll(withVPattern)];
  for (const m of withVMatches) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const num = parseFloat(m[1]);
    addComp('voltage_source', num, m[0], start, end);
  }

  // 8. Extract "resistor(s) R1 and R2" or "capacitor(s) C1 and C2" followed by values
  const namedCompPattern = /\b(resistor|resistors|capacitor|capacitors)\s+((?:R|C)\d+(?:\s*(?:and|,)\s*(?:R|C)\d+)+)\s*=\s*(\d+\.?\d*)\s*(Ω|kΩ|mΩ|µF|uF|nF|pF)/gi;
  const namedCompMatches = [...text.matchAll(namedCompPattern)];
  for (const m of namedCompMatches) {
    const kind = m[1].toLowerCase().replace(/s$/, '');
    const names = m[2].split(/\s*(?:and|,)\s*/);
    const num = parseFloat(m[3]);
    const unitStr = m[4];
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;

    let type: RawComponent['type'];
    if (kind === 'resistor') type = 'resistor';
    else if (kind === 'capacitor') type = 'capacitor';
    else continue;

    const info = classifyUnit(unitStr);
    if (!info) continue;
    const value = num * info.scale;

    for (const name of names) {
      const cleanName = name.trim();
      if (cleanName) {
        results.push({ id: cleanName, type, value, raw: m[0] });
      }
    }
    usedRanges.push([start, end]);
  }

  // 9. Value recovery: try to detect "12V source with two resistors 10 and 5"
  //    where the numbers 10 and 5 should be interpreted as ohms
  const recoverResistors = /\b(resistor|resistors)\s+((?:\d+\.?\d*\s*(?:and|,)\s*)+\d+\.?\d*)\b/gi;
  const recoverMatches = [...text.matchAll(recoverResistors)];
  for (const m of recoverMatches) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;

    const nums = m[2].match(/\d+\.?\d*/g);
    if (nums) {
      for (const nStr of nums) {
        const num = parseFloat(nStr);
        const id = nextId('resistor');
        results.push({ id, type: 'resistor', value: num, raw: nStr });
      }
    }
    usedRanges.push([start, end]);
  }

  return results;
}

function inferUnitFromType(type: RawComponent['type']): { type: RawComponent['type']; scale: number; displayUnit: string } | null {
  switch (type) {
    case 'voltage_source': return { type, scale: 1, displayUnit: 'V' };
    case 'current_source': return { type, scale: 1, displayUnit: 'A' };
    case 'resistor': return { type, scale: 1, displayUnit: 'Ω' };
    case 'capacitor': return { type, scale: 1, displayUnit: 'F' };
    case 'inductor': return { type, scale: 1, displayUnit: 'H' };
    default: return null;
  }
}

// ── Detect configuration ─────────────────────────────────────────────────────

function detectConfiguration(text: string): 'series' | 'parallel' | 'mixed' | 'unknown' {
  const t = text.toLowerCase();

  // Check for explicit configuration keywords
  if (t.includes('connected in parallel') || /\bin\s+parallel\b/.test(t)) {
    if (t.includes('connected in series') || /\bin\s+series\b/.test(t)) {
      return 'mixed';
    }
    return 'parallel';
  }

  if (t.includes('connected in series') || /\bin\s+series\b/.test(t)) {
    return 'series';
  }

  // Only infer "divider" → series if explicitly requesting voltage divider analysis
  if (t.includes('voltage divider') || t.includes('potential divider')) {
    return 'series';
  }

  // Do NOT auto-infer configuration from component count alone
  // Let detectCircuitType handle explicit keyword matching first
  return 'unknown';
}

// ── Detect circuit type ─────────────────────────────────────────────────────

function detectCircuitType(
  text: string,
  config: 'series' | 'parallel' | 'mixed' | 'unknown',
  components: RawComponent[],
): CircuitType {
  const t = text.toLowerCase();
  const hasR = components.some(c => c.type === 'resistor');
  const hasC = components.some(c => c.type === 'capacitor');
  const hasL = components.some(c => c.type === 'inductor');
  const hasV = components.some(c => c.type === 'voltage_source');
  const hasI = components.some(c => c.type === 'current_source');
  const resistorCount = components.filter(c => c.type === 'resistor').length;

  // ═══════════════════════════════════════════════════════════════════════════
  // PRIORITY 1: EXPLICIT TOPOLOGY KEYWORDS
  // If user explicitly states topology, honor it above all inference
  // ═══════════════════════════════════════════════════════════════════════════

  // Check for explicit "series" keyword (e.g., "connected in series")
  const hasSeriesKeyword = /\bconnected\s+in\s+series\b/.test(t) ||
                           /\bin\s+series\b/.test(t) ||
                           /\bseries\s+circuit\b/.test(t) ||
                           /\bseries\s+resistor/.test(t);

  // Check for explicit "parallel" keyword (e.g., "connected in parallel")
  const hasParallelKeyword = /\bconnected\s+in\s+parallel\b/.test(t) ||
                             /\bin\s+parallel\b/.test(t) ||
                             /\bparallel\s+circuit\b/.test(t) ||
                             /\bparallel\s+resistor/.test(t);

  // Check for explicit "voltage divider" request - user must ask for divider analysis
  const hasVoltageDividerRequest = /\bvoltage\s+divider\b/.test(t) ||
                                   /\bpotential\s+divider\b/.test(t) ||
                                   /\bdivider\s+circuit\b/.test(t);

  // If explicit series keyword and no voltage divider request → DC series
  if (hasSeriesKeyword && resistorCount >= 2) {
    return 'dc_series';
  }

  // If explicit parallel keyword → DC parallel
  if (hasParallelKeyword && resistorCount >= 2) {
    return 'dc_parallel';
  }

  // If explicit voltage divider request → voltage divider
  // This is a special case: user explicitly wants divider analysis
  if (hasVoltageDividerRequest && resistorCount >= 2) {
    return 'voltage_divider';
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PRIORITY 2: RC/RL TRANSIENT CIRCUITS (component-based detection)
  // ═══════════════════════════════════════════════════════════════════════════

  // RC circuits
  if (hasR && hasC) {
    if (t.includes('discharg')) return 'rc_discharging';
    return 'rc_charging';
  }

  // RL circuits
  if (hasR && hasL) return 'rl_circuit';

  // ═══════════════════════════════════════════════════════════════════════════
  // PRIORITY 3: INFERRED TOPOLOGY (only when no explicit keywords)
  // ═══════════════════════════════════════════════════════════════════════════

  // R1/R2 labeling alone does NOT imply voltage divider unless explicitly requested
  // Only use voltage divider if:
  // - Config matches AND
  // - User explicitly asks for output/divider analysis
  if (config === 'series' && resistorCount >= 2 && hasVoltageDividerRequest) {
    return 'voltage_divider';
  }

  // Parallel from config or "across" keyword
  if (config === 'parallel' && resistorCount >= 2) {
    return 'dc_parallel';
  }
  if (resistorCount >= 2 && config === 'unknown') {
    if (t.includes('across')) return 'dc_parallel';
  }

  // Power analysis
  if (t.includes('power') && hasR && !hasV && !hasI) return 'power_analysis';

  // DC series / basic Ohm's law (default for single resistor or inferred series)
  if ((hasV || hasI) && hasR) return 'dc_series';
  if (hasV && hasI) return 'dc_series';

  return 'unknown';
}

// ── Build parse error messages ───────────────────────────────────────────────

function buildParseError(components: RawComponent[], config: string): string | null {
  const hasV = components.some(c => c.type === 'voltage_source');
  const hasI = components.some(c => c.type === 'current_source');
  const hasSource = hasV || hasI;
  const resistors = components.filter(c => c.type === 'resistor');
  const capacitors = components.filter(c => c.type === 'capacitor');
  const inductors = components.filter(c => c.type === 'inductor');

  if (components.length === 0) {
    return 'Unable to extract component values. Include voltage, resistance, or other values.';
  }

  if (resistors.length > 0 && !hasSource && capacitors.length === 0 && inductors.length === 0) {
    return 'Missing source voltage or current.';
  }

  if (hasSource && resistors.length === 0 && capacitors.length === 0 && inductors.length === 0) {
    return 'Missing load (resistance, capacitance, or inductance).';
  }

  if (config === 'voltage_divider' && resistors.length < 2) {
    return 'Need one more resistor value for voltage divider.';
  }

  if (config === 'parallel' && resistors.length < 2) {
    return 'Need at least two resistor values for parallel analysis.';
  }

  const hasR = resistors.length > 0;
  const hasC = capacitors.length > 0;
  if (hasC && !hasR) {
    return 'Missing resistance value for RC analysis.';
  }

  return 'Unable to determine circuit configuration.';
}

// ── Main builder ─────────────────────────────────────────────────────────────

export function buildCircuitModel(query: string, source: 'text' | 'image' = 'text'): CircuitModel {
  // Step 1: Detect domain
  const domain = detectDomain(query);

  // Step 2: If theory domain, return theory model
  if (domain === 'theory') {
    return {
      id: uid(),
      circuitType: 'theory',
      configuration: 'unknown',
      components: [],
      sourceVoltage: null,
      sourceCurrent: null,
      frequency: null,
      domain: 'math',
      rawQuery: query,
      confidence: 0.9,
      source,
      parseError: null,
      mathDomain: 'Engineering Theory',
    };
  }

  // Step 3: If math domain, return math model
  if (domain === 'math') {
    return {
      id: uid(),
      circuitType: 'engineering_math',
      configuration: 'unknown',
      components: [],
      sourceVoltage: null,
      sourceCurrent: null,
      frequency: null,
      domain: 'math',
      rawQuery: query,
      confidence: 0.7,
      source,
      parseError: null,
      mathDomain: 'Engineering Mathematics',
    };
  }

  // Step 3: Normalize text
  const normalized = normalizeSynonyms(normalizeUnits(query));

  // Step 4: Extract components
  const rawComps = extractRawComponents(normalized);
  const configuration = detectConfiguration(normalized);
  const circuitType = detectCircuitType(normalized, configuration, rawComps);

  // Step 5: Convert raw components to Component[]
  const components: Component[] = rawComps.map(rc => {
    const info = inferUnitFromType(rc.type)!;
    return {
      id: rc.id,
      type: rc.type,
      value: rc.value,
      unit: info.displayUnit,
      label: formatLabel(rc.value, info.displayUnit),
    };
  });

  const sourceVoltage = rawComps.find(c => c.type === 'voltage_source')?.value ?? null;
  const sourceCurrent = rawComps.find(c => c.type === 'current_source')?.value ?? null;

  // Frequency detection
  let frequency: number | null = null;
  const freqMatch = query.match(/(\d+\.?\d*)\s*(hz|khz|mhz|ghz)/i);
  if (freqMatch) {
    const num = parseFloat(freqMatch[1]);
    const unit = freqMatch[2].toLowerCase();
    frequency = unit === 'ghz' ? num * 1e9 : unit === 'mhz' ? num * 1e6 : unit === 'khz' ? num * 1e3 : num;
  }

  // Circuit domain
  let circuitDomain: CircuitModel['domain'] = 'DC';
  const t = query.toLowerCase();
  if (frequency !== null || t.includes(' ac ') || t.includes('alternating') || t.includes('impedance')) {
    circuitDomain = 'AC';
  }
  if (circuitType === 'rc_charging' || circuitType === 'rc_discharging' || circuitType === 'rl_circuit') {
    circuitDomain = 'transient';
  }

  // Confidence
  const knownTypes = new Set(rawComps.map(c => c.type)).size;
  const confidence = Math.min(0.95, 0.4 + knownTypes * 0.15 + (circuitType !== 'unknown' ? 0.2 : 0));

  // Parse error
  const parseError = circuitType === 'unknown'
    ? buildParseError(rawComps, configuration)
    : null;

  return {
    id: uid(),
    circuitType,
    configuration,
    components,
    sourceVoltage,
    sourceCurrent,
    frequency,
    domain: circuitDomain,
    rawQuery: query,
    confidence,
    source,
    parseError,
  };
}

// ── Mock image model ─────────────────────────────────────────────────────────

export function buildMockImageModel(): CircuitModel {
  const configs: CircuitModel[] = [
    {
      id: uid(), circuitType: 'rc_charging', configuration: 'series',
      components: [
        { id: 'V1', type: 'voltage_source', value: 5, unit: 'V', label: '5 V' },
        { id: 'R1', type: 'resistor', value: 1000, unit: 'Ω', label: '1 kΩ' },
        { id: 'C1', type: 'capacitor', value: 100e-6, unit: 'F', label: '100 µF' },
      ],
      sourceVoltage: 5, sourceCurrent: null, frequency: null,
      domain: 'transient', rawQuery: '[image input]', confidence: 0.82, source: 'image', parseError: null,
    },
    {
      id: uid(), circuitType: 'dc_series', configuration: 'series',
      components: [
        { id: 'V1', type: 'voltage_source', value: 12, unit: 'V', label: '12 V' },
        { id: 'R1', type: 'resistor', value: 330, unit: 'Ω', label: '330 Ω' },
        { id: 'R2', type: 'resistor', value: 220, unit: 'Ω', label: '220 Ω' },
      ],
      sourceVoltage: 12, sourceCurrent: null, frequency: null,
      domain: 'DC', rawQuery: '[image input]', confidence: 0.78, source: 'image', parseError: null,
    },
    {
      id: uid(), circuitType: 'dc_parallel', configuration: 'parallel',
      components: [
        { id: 'V1', type: 'voltage_source', value: 9, unit: 'V', label: '9 V' },
        { id: 'R1', type: 'resistor', value: 100, unit: 'Ω', label: '100 Ω' },
        { id: 'R2', type: 'resistor', value: 200, unit: 'Ω', label: '200 Ω' },
      ],
      sourceVoltage: 9, sourceCurrent: null, frequency: null,
      domain: 'DC', rawQuery: '[image input]', confidence: 0.74, source: 'image', parseError: null,
    },
  ];
  return configs[Math.floor(Math.random() * configs.length)];
}

export function circuitTypeLabel(ct: CircuitType): string {
  const map: Record<CircuitType, string> = {
    dc_series: 'DC Series Circuit',
    dc_parallel: 'DC Parallel Circuit',
    voltage_divider: 'Voltage Divider',
    current_divider: 'Current Divider',
    rc_charging: 'RC Charging Circuit',
    rc_discharging: 'RC Discharging Circuit',
    rl_circuit: 'RL Circuit',
    power_analysis: 'Power Analysis',
    engineering_math: 'Engineering Mathematics',
    theory: 'Engineering Theory',
    unknown: 'Engineering Problem',
  };
  return map[ct];
}
