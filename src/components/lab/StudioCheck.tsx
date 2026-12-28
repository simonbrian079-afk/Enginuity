// Practice mode: the student works the drawn circuit on paper, then has each answer marked.
import { useMemo, useState } from 'react';
import { buildNodes, describeNodes, solveCircuit, type Part, type Wire } from '../../lib/labSolver';
import { mark } from '../../lib/checkWork';

interface Props { parts: Part[]; wires: Wire[]; practice: boolean; onToggle: () => void }

export function StudioCheck({ parts, wires, practice, onToggle }: Props) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const questions = useMemo(() => {
    if (!practice) return [];
    try {
      if (parts.some((p) => (p.kind === 'V' || p.kind === 'I') && p.src === 'ac')) return [];
      const sol = solveCircuit(parts, wires, 'dc');
      const nodes = describeNodes(parts, wires).filter((n) => n.index !== 0).map((n) => ({ key: `v${n.index}`, label: `Voltage at ${n.name} (${n.members.join(', ')}), in volts`, truth: sol.nodes[n.index].re }));
      const nm = buildNodes(parts, wires);
      const currents = sol.elements.filter((e) => e.part.kind === 'R').map((e) => {
        const a = nm.nodeOf.get(`${e.part.id}.a`), b = nm.nodeOf.get(`${e.part.id}.b`);
        const name = (k?: number) => (k ? `N${k}` : 'ground');
        return { key: `i${e.part.id}`, label: `Current in ${e.part.name}, from ${name(a)} to ${name(b)}, in amps`, truth: e.i.re };
      });
      return [...nodes, ...currents];
    } catch { return []; }
  }, [practice, parts, wires]);

  const tried = questions.filter((q) => answers[q.key]?.trim());
  const right = tried.filter((q) => mark(answers[q.key], q.truth).ok).length;

  return (
    <section className="cs-card wide">
      <div className="cs-card-head">
        <h3>Check my working</h3>
        <button type="button" className={`cs-btn${practice ? ' primary' : ''}`} aria-pressed={practice} onClick={() => { onToggle(); setChecked(false); setAnswers({}); }}>{practice ? 'Show solutions' : 'Practise this circuit'}</button>
      </div>
      {!practice ? <p className="cs-fine">Hides the answers so you can solve the circuit on paper and have each value marked.</p>
        : !questions.length ? <p className="cs-fine">Build a complete DC circuit with a ground to practise on.</p>
          : (
            <>
              <div className="vl-cols">
                {questions.map((q) => {
                  const r = checked && answers[q.key]?.trim() ? mark(answers[q.key], q.truth) : null;
                  return (
                    <label key={q.key} className="cs-field">
                      <span>{q.label}</span>
                      <input value={answers[q.key] ?? ''} placeholder="e.g. 5.2 or 3.5m" onChange={(e) => { setAnswers({ ...answers, [q.key]: e.target.value }); setChecked(false); }} />
                      {r && <small style={{ color: r.ok ? '#68c995' : '#e08a7a' }}>{r.ok ? '✓ ' : '✗ '}{r.note}</small>}
                    </label>
                  );
                })}
              </div>
              <div className="cs-row-actions"><button type="button" className="cs-btn primary" disabled={!tried.length} onClick={() => setChecked(true)}>Check answers</button></div>
              {checked && <p className="vl-status ok" role="status">{right} of {tried.length} correct.</p>}
            </>
          )}
    </section>
  );
}
