// The local formula library, shaped for the Formula Engine cards.
// It reads src/data/formulas (the older hand-written list plus every per-subject file that all.ts picks up).
import { FORMULA_DATABASE } from '../data/formulas';
import { ALL_FORMULAS } from '../data/formulas/all';

const SUBJECT: Record<string, string> = {
  'High School Sciences & Math': 'Mathematics',
  'Differential Equations (ODE)': 'Differential Equations',
  'Statistics & Probability': 'Statistics',
  'Geometry & Trigonometry': 'Trigonometry',
  'Engineering Mechanics': 'Mechanics',
  'Fluid Mechanics': 'Fluids',
  'Engineering Materials': 'Materials',
  'Circuit & Network Theory': 'Circuits',
  'Physical Electronics': 'Electronics',
  'Analog Electronics': 'Electronics',
  'Digital Electronics': 'Digital Electronics',
  'Instrumentation & Measurements': 'Instrumentation',
  'Signals & Systems': 'Signals',
  'Control Systems': 'Control',
  'Engineering Drawing & CAD': 'Drawing and CAD',
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(law|theorem|equation)$/, '');
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);

function fromEntry(e: any): Record<string, any> {
  const subject = text(e.subject);
  const apps = list(e.applications).map(text).filter(Boolean);
  const ex = e.example;
  return {
    id: 'local-' + (text(e.id) || slug(text(e.name))),
    origin: 'textbook',
    type: 'Formula',
    discipline: SUBJECT[subject] ?? (subject || 'General'),
    topic: [text(e.topic), text(e.subtopic)].filter(Boolean).join(' / '),
    title: text(e.name),
    definition: text(e.description),
    formula_label: text(e.topic) || undefined,
    formula_expression: text(e.expression),
    variables: list(e.variables).map((v) => ({ symbol: text(v?.symbol), definition: text(v?.definition), unit: text(v?.unit) || undefined })).filter((v) => v.symbol),
    applications: apps.join('. '),
    tags: list(e.tags).map(text),
    example: ex && (list(ex.steps).length || ex.result)
      ? { given: text(ex.given), find: text(ex.find), steps: list(ex.steps).map(text).filter(Boolean), result: text(ex.result) }
      : undefined,
  };
}

function fromRow(e: any): Record<string, any> {
  const lines = text(e.content).split('\n').map((l) => l.trim()).filter(Boolean);
  const defLine = lines.find((l) => /^Definition:/i.test(l)) ?? lines[0] ?? '';
  const appLine = lines.find((l) => /applications?:/i.test(l));
  const notes = lines.filter((l) => l !== defLine && l !== appLine && !/^[-\u2022]?\s*applications?:/i.test(l)).map((l) => l.replace(/^[\u2022-]\s*/, ''));
  const valid = list(e.constraints).map(text).filter(Boolean);
  return {
    id: 'local-' + slug(text(e.title)),
    origin: 'textbook',
    type: e.type === 'Theory' ? 'Theorem' : text(e.type) || 'Formula',
    discipline: SUBJECT[text(e.discipline)] ?? (text(e.discipline) || 'General'),
    topic: text(e.topic),
    title: text(e.title),
    definition: [defLine.replace(/^Definition:\s*/i, ''), ...notes.slice(0, 2)].join(' ') + (valid.length ? ` Valid when: ${valid.join('; ')}.` : ''),
    formula_expression: text(e.expression),
    variables: list(e.variables).map((v) => ({ symbol: text(v?.symbol), definition: text(v?.definition) })).filter((v) => v.symbol),
    applications: appLine ? appLine.replace(/^.*applications?:\s*/i, '') : '',
  };
}

function build(): Record<string, any>[] {
  const seen = new Set<string>();
  const out: Record<string, any>[] = [];
  const all: any[] = [...list(ALL_FORMULAS), ...list(FORMULA_DATABASE)];
  for (const raw of all) {
    try {
      const entity = raw && 'subject' in raw ? fromEntry(raw) : fromRow(raw);
      const k = key(entity.title);
      if (!entity.title || !entity.formula_expression || seen.has(k)) continue;
      seen.add(k);
      out.push(entity);
    } catch {
      /* one bad row never hides the rest */
    }
  }
  return out;
}

export const localEntities = build();
