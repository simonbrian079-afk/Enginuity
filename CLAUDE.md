# Enginuity

Engineering reasoning platform for university Electrical and Electronics Engineering students.
A student types or attaches a question; Enginuity solves it with exact working, shows the answer first and the
working on request.

Stack: Vite, React, TypeScript, Tailwind, framer-motion, KaTeX. Backend: one Supabase Edge Function (`ask`).

## How a question is answered (src/lib/pipeline.ts)

`runTextPipeline` routes each question, in this order:

1. Several questions in one box (`1.` `2.` `(a)` `(i)` bullets): split, solve each, show one card per question.
2. Circuit theorems (Thevenin, Norton, max power, superposition, delta-wye): `theoremSolve.ts` + `Theorems.ts`.
3. AC circuits (phasors, impedance, power factor): `acSolve.ts` + `acMath.ts`.
4. Circuit with no stated connection: ask, never guess (`clarification`).
5. Netlist circuits: `netlistSolve.ts`.
6. Everyday circuits (Ohm, series, parallel, divider): `leanCircuits.ts`.
7. Old local solver for RC transients and simple maths: `solver.ts`.
8. Everything else: the AI tutor through `callAiFallback` (streams, answer cache in `answerCache.ts`).

### The rule for circuits: the AI reads, the program computes

For every exact solver the AI only READS the question into JSON (mode `theorem`, `ac`, `netlist`). The numbers are
computed exactly by our own code, the working is written by our code, and the diagrams are drawn by our code
(`theoremDiagram.ts`). Never let the AI produce numbers for these. If the JSON is not trusted, the function returns
`null` and the question falls through to the next route.

### Working format

- Theorems: lines start `Step N: ...`; sentences are indented 2 spaces, equations 4 spaces (plain text, converted by
  `theoremMath.ts`).
- AC: same layout, but the equations are already LaTeX and shown by `AcWorking` in `SolutionWorkspace.tsx`.
- New exact solvers should follow the same house style and add their `circuit_type` to the right set in
  `SolutionWorkspace.tsx` (`THEOREM_TYPES`, `AC_TYPES`, `EXACT_CIRCUIT`).

## Files worth knowing

- `src/pages/AskEnginuity.tsx`: home screen (greetings, input box, attachments).
- `SolutionWorkspace.tsx`: solution page. Answer first, working on request, handwriting labels, no boxes around answers.
  Markdown tables from the AI are drawn as real tables.
- `src/lib/ask.ts`: browser side. Only talks to Supabase. API keys never reach the browser.
- `supabase/functions/ask/index.ts`: server. Modes: problem, theory, extract, followup, netlist, theorem, ac.
  Providers: Gemini first (with a backup model), then OpenAI, Claude, OpenRouter. Hard questions go to Claude first.
  Tools for the model: calculate, check_equal, integrate, laplace_check.
- `src/lib/Attachments.ts`: images, PDF, Word, text into questions.

## Commands

- Run locally: `npm run dev` (hard refresh the browser with Ctrl+Shift+R).
- Deploy the server function after any change in `supabase/functions/ask`: `npx supabase functions deploy ask`.
- Server logs: Supabase dashboard, Edge Functions, `ask`, Logs (look for `ask timing` lines).

## Style rules

- Writing in the app and in prompts: concise, natural, no corporate or brochure language.
- Solutions: clear step-by-step working, a plain-language sentence on what the result means, final answers shown
  clearly. Server prompts forbid markdown headings and bold; maths is LaTeX in `$...$` and `$$...$$`.
- Greetings on the home screen read as "phrase, Name" (for example "Where should we start, Simon?").
- Do not use `localStorage` for anything that must work in an artifact preview; in the app it is fine, always inside
  try/catch.

## Quick regression questions (type each into the app)

1. "A 24 V source feeds R1 = 6 Ω. The other end of R1 is node a. R2 = 12 Ω connects from node a to ground, and the load
   RL = 8 Ω also connects from node a to ground. Find the Thevenin equivalent seen by RL." → Vth = 16 V, Rth = 4 Ω.
2. Same circuit, Norton → IN = 4 A, RN = 4 Ω.
3. "...Find the RL to connect across R2 for maximum power transfer, and that power." (RL not given) → RL = 4 Ω, Pmax = 16 W.
4. "V1 = 10 V is connected from node a to ground. R1 = 5 Ω connects a to b, R2 = 10 Ω connects b to ground, and a 2 A
   current source pushes current into node b from ground. Find the current through R2 by superposition." → 1.333 A.
5. "Convert a delta network with Rab = 30 Ω, Rbc = 60 Ω, Rca = 90 Ω to its equivalent wye." → Ra 15, Rb 10, Rc 30 Ω.
6. "A 10 V peak, 50 Hz source feeds R = 100 Ω, L = 0.1 H and C = 10 µF in series. Find the current, the voltage across
   the capacitor, and the total impedance." → I = 32.91 mA ∠ 70.78°, VC = 10.48 V ∠ -19.22°, Z = 303.8 Ω ∠ -70.78°.
7. "A 120 V rms, 60 Hz source feeds R = 30 Ω in series with L = 106.1 mH. Find the real power, reactive power, apparent
   power and power factor delivered by the source." → about 172.8 W, 230.4 var, 288 VA, pf 0.6 lagging.
8. "A 2 A rms current source at 0° drives R = 50 Ω, L = 50 mH and C = 20 µF in parallel at ω = 1000 rad/s. Find the
   voltage across the combination and the currents through L and C." → V = 100 V ∠ 0°, IL = 2 A ∠ -90°, IC = 2 A ∠ 90°.

## Roadmap

- Phase 3 (circuit engine): theorems done, AC and phasors done. Next: transients and Laplace-domain circuits,
  three-phase, then image-to-circuit (Phase 4).
- Open items: measure response speed with the `ask timing` logs, add a Claude API key for the hard-question route,
  home background redesign (drop the grid, golden particles in a galaxy-like space).