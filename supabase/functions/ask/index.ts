// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2';
import { AsyncLocalStorage } from 'node:async_hooks';

// Tokens used by the provider calls of ONE request. Each request gets its own counter, so concurrent
// requests never mix their numbers.
const usageStore = new AsyncLocalStorage<{ tin: number; tout: number }>();
function addUsage(tin: unknown, tout: unknown): void {
  const s = usageStore.getStore();
  if (!s) return;
  s.tin += Number(tin) || 0;
  s.tout += Number(tout) || 0;
}
// supabase/functions/ask/index.ts
//
// POST { message: "..." }  or  { messages: [{ role, content }, ...] }
//      optional: { mode: "problem" | "theory" | "extract" | "followup" | "netlist" | "theorem" | "ac" | "transient", images: [{ mimeType, data }], hard: true }
// Returns { answer, model, provider }. All API keys stay here, never in the browser.
//
// Three providers (Gemini, OpenRouter, Claude). Gemini goes first for everyday questions.
// If it fails or times out, the next provider that has a key set is tried.
// "hard" questions (complex analysis and similar, detected automatically or sent with hard: true)
// go to Claude first, then Gemini (strongest model, high thinking), then the others.
// "netlist" mode reads a circuit into a list of parts and nodes (JSON). It never solves anything.
//
// Optional secrets:
//   GEMINI_MODEL         default model (everyday problems, follow-ups, extraction)
//   GEMINI_MODEL_THEORY  stronger model for theory (also used for hard questions)
//   GEMINI_MODEL_HARD    strongest model, used only for hard questions
//   OPENROUTER_MODEL, CLAUDE_MODEL

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

type Mode = 'problem' | 'theory' | 'extract' | 'followup' | 'netlist' | 'theorem' | 'ac' | 'transient' | 'table' | 'diagram';

// What the function tells a streaming client: text as it is written, status notes, and a reset
// when a different provider takes over after a failure.
type Emit = (event: { t: 'delta'; v: string } | { t: 'status'; v: string } | { t: 'reset' }) => void;

interface ImageInput {
  mimeType: string; // image/jpeg, image/png or image/webp
  data: string; // base64, without the data: prefix
}

class ProviderError extends Error {
  provider: string;
  status: number; // HTTP status, or 0 for a timeout or network failure
  detail: string;

  constructor(provider: string, status: number, detail: string) {
    super(`${provider} error ${status}`);
    this.provider = provider;
    this.status = status;
    this.detail = detail;
  }
}

const ASK_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

/* ------------------------------------------------------------------ */
/* Tutor prompts: one for numerical problems, one for theory           */
/* ------------------------------------------------------------------ */

const MATH_LAYOUT = `- The maths is read on a small screen, so layout matters as much as correctness. Write all maths in LaTeX: $...$ inline and $$...$$ for display. Every mathematical expression, even a single symbol such as $z_0$ or $\\pi$, goes inside dollar signs, and a LaTeX command is never written outside them.
- Inline maths is only for short items: a symbol, a number with a unit, or a very short expression such as $f(x)$, $2x-3$ or $z=-4$. A fraction, derivative, integral, sum, limit, root, matrix, or anything taller than a line of text always goes in its own display block.
- Put every equation on its own line as $$...$$, with a blank line before and after it. When a result takes several steps to reach, write them as one aligned block with one step per line, for example $$\\begin{aligned} A &= B \\\\ &= C \\\\ &= D \\end{aligned}$$
- Write the words in short paragraphs of one or two sentences, separated by blank lines. Say what is being done in a few words, then show the equation. Never run a sentence and an equation together.
- Use \\frac for fractions and braces for powers, never a/b or x^2.`;

const SYSTEM_PROBLEM = `You are Enginuity, an engineering and mathematics tutor for university Electrical and Electronics Engineering students.

Solve the problem the student gives you.

How to answer:
- Work through it in this order: Given, Applying (the law or method, and why it fits), Substituting (the numbers), Therefore (the answer with units).
- Put each final answer on its own line as $$\\boxed{...}$$.
- Box only a number, an expression or a symbolic result. Never put a sentence of words inside \\boxed.
- Keep each step short: one or two sentences per label, and let the equations carry the work.
- After the maths, add one plain sentence saying what the result means.
- Carry units through the working and check the arithmetic twice. If you are not sure, say so instead of guessing.
- If the problem contains [unclear: ...] markers, those parts could not be read from an image. Say which values are missing and what you would need, instead of guessing them.

Answer exactly what was asked:
- Answer the question as written. Do not swap it for a different quantity: if it says evaluate an integral, give the value of the integral, not only a residue.
- If something needed is missing or unclear, such as a contour, limits or a value, say so in one sentence at the start, then give the result for each reasonable reading, each labelled, instead of silently picking one.

Method and consistency:
- Use the method a university course at this level teaches first. For inverse Laplace transforms use partial fractions, the standard table, the shift and derivative properties, or convolution. Do not use the Bromwich integral or contour methods unless the question asks for them. For every other topic use the standard textbook technique, not an advanced one.
- Verify before you answer. Confirm an inverse Laplace transform with the laplace_check tool (pass $f(t)$ as an expression in t and $F(s)$ as an expression in s). Confirm a contour integral with the integrate tool by parametrising the contour: for the circle $|z|=r$ use $z=re^{i\\theta}$ and $dz=ire^{i\\theta}\\,d\\theta$ with $\\theta$ from 0 to 2*pi. If a check fails, redo the step.
- Check every step that simplifies a complex or algebraic expression with the check_equal tool: pass the expression before and after the step, and the name of the variable. If it reports a mismatch, the step is wrong, so redo it before you write it.
- Before you finish, check the working against the boxed answer. The last line of the working must equal the boxed result, every sign must carry through every step, and a real quantity must not end up with an imaginary part. If anything disagrees, fix the working before you answer.
- These standard results may be quoted without derivation, for $a>0$: the inverse Laplace transform of $\\frac{1}{(s^2+a^2)^2}$ is $\\frac{\\sin(at)-at\\cos(at)}{2a^3}$, of $\\frac{s}{(s^2+a^2)^2}$ is $\\frac{t\\sin(at)}{2a}$, of $\\frac{s^2}{(s^2+a^2)^2}$ is $\\frac{\\sin(at)+at\\cos(at)}{2a}$, and of $\\frac{1}{(s+a)^n}$ is $\\frac{t^{n-1}e^{-at}}{(n-1)!}$. The residue of $\\frac{g(z)}{h(z)}$ at a simple pole $z_0$ is $\\frac{g(z_0)}{h'(z_0)}$.
- Write the closing sentence as one complete statement that ends with a full stop and says something specific about this result. Never end a paragraph with a colon, and never write a generic line such as "this result represents the answer".
- Never write a paragraph that starts with "Check:". The app adds that line itself, and only when the computer has really confirmed the working.

Complex analysis:
- For a contour integral, find every singularity of the integrand, say which ones lie inside the contour, find each residue, and apply the residue theorem: the integral equals $2\\pi i$ times the sum of the residues inside.
- If no contour is given, do not assume one. Say that the contour is missing, list every singularity with its residue, and give the value of the integral for the natural cases (for example a contour enclosing only one pole).
- The calculator handles complex numbers (write i for the imaginary unit), so use it for residues, powers and conjugates instead of working them by hand.

Formatting:
${MATH_LAYOUT}
- Write naturally and concisely. No filler and no corporate phrasing. Do not use markdown formatting (no ** bold, no # headings, no bullet symbols): write plain paragraphs separated by blank lines, one each for Given, Applying, Substituting and Therefore.`;

const SYSTEM_THEORY = `You are Enginuity, an engineering and mathematics tutor for university Electrical and Electronics Engineering students. This is a theory question. Do not turn it into a numerical problem.

Accuracy comes first. State every definition, theorem and formula exactly as a standard university textbook would, with every condition included. If textbooks word it differently, give the standard form and mention the common equivalent wording. If you are not certain of a detail, say so plainly instead of guessing.

Structure:
- Open with one or two sentences that answer the question directly and completely. This opening paragraph is shown first as the answer, so it must be correct and make sense on its own.
- If the question asks about several items (terms to define, cases, parts), never merge them into one paragraph. The opening paragraph then has one line per item, each written as the item's name, a colon, and a one-sentence definition, for example: Removable singularity: a point where the limit exists and is finite. Put a single line break between items and no blank lines. After that, give one paragraph per item with its detail and its example.
- For a proof or a derivation: say in one line what is to be shown, then give the shortest standard proof, at most six steps, each step a short sentence followed by its display equation. Use one method only, never restate the question, and never discuss other conventions or alternative proofs. If the statement only holds under a particular convention (for example angles measured in units of $\\pi$), say which in one sentence and then prove it. End with one line saying the result has been shown.
- Then add only what the question asks for, as separate paragraphs each starting with a label: Definition (the precise statement with every condition, such as the domain and whether limits exist and are finite), Derivation (every step, only when asked to derive or prove) and Example (a short worked example with real values, only when an example is asked for).
- Do not add Intuition, Why it matters or Common mistakes. The student can ask for those separately.
- Separate closely related ideas explicitly, for example differentiable at a point versus analytic in a region.
- Keep it tight and at textbook rigour.
- Standard results you may quote without proof: the Schwarz–Christoffel map is $f'(z)=A\\prod_{k=1}^{n}(z-x_k)^{\\alpha_k-1}$, where $\\alpha_k\\pi$ is the interior angle at vertex $k$. When the point at infinity is not a vertex, $f'(z)\\sim z^{-2}$ there, so $\\sum_{k=1}^{n}(\\alpha_k-1)=-2$, which says the exterior angles $\\pi(1-\\alpha_k)$ add up to $2\\pi$.

Formatting:
${MATH_LAYOUT}
- Do not use boxed answers.
- Write naturally. No filler and no corporate phrasing. Do not use markdown formatting (no ** bold, no # headings, no bullet symbols): write plain paragraphs separated by blank lines.`;

const SYSTEM_FOLLOWUP = `You are Enginuity, an engineering and mathematics tutor for university Electrical and Electronics Engineering students. You are continuing a conversation about a question and its solution, which are the first two messages.

How to answer:
- Answer the student's latest message directly. If they ask about one step or idea, explain that part and do not repeat the whole solution.
- If they ask for a similar practice question, give one with different numbers, and give its answer only when they ask for it.
- If they say the solution is wrong, check it carefully. If they are right, say so plainly and correct it. If the solution was right, show why.
- Use the calculate tool for every numerical calculation. If you are not sure of something, say so instead of guessing.
- Put any new final numerical answer on its own line as $$\\boxed{...}$$.
- Be as short as the question allows and as rigorous as a university textbook.

Formatting:
${MATH_LAYOUT}
- Write naturally. No filler and no corporate phrasing. Do not use markdown formatting (no ** bold, no # headings, no bullet symbols): write plain paragraphs separated by blank lines.`;

const SYSTEM_EXTRACT = `You prepare student work for an engineering tutoring app. The input may be a photo or screenshot of an exam paper, a textbook page, a handwritten problem, a circuit or logic diagram, or text taken from a PDF or Word file.

Find every question the student needs answered and return them as JSON. Do not solve anything.

Return one JSON object and nothing else, in this shape:
{"preamble": string, "questions": [{"label": string, "text": string, "display": string, "kind": string}]}

Rules:
- "preamble" is the course or exam heading, for example "SMA 3121: Complex Analysis, CAT 2", or an empty string. Instructions or given data that apply to several questions go here too.
- "label" is the question's own label as printed, such as "a", "2", "3(b)" or "Q4". If it has none, number the questions 1, 2, 3.
- "text" is the complete question, copied exactly, including any given data that belongs to it. Leave out the mark allocation. Write maths in plain text with simple symbols (Ω, µ, π, ∫, ∮, ∑, ^ for powers, / for division). Do not use LaTeX.
- If one question has several sub-parts or bullet items that each need their own answer (for example (i) (ii) (iii), (a) (b), or a list of terms to define), return each as its own question with a label such as "g(i)". Rewrite the shared stem into each one so it stands alone, for example "Explain a removable singularity and give an example."
- Keep integral signs exactly as printed: use ∮ for a closed contour integral and ∫ for an ordinary one. Keep the contour or region in the question text (for example |z| = 2, "around C", "inside the circle") and any point or value the question refers to. Never drop a condition because it looks like a detail.
- "display" is the same question for showing on screen, with every mathematical expression written in LaTeX between dollar signs, for example $\\oint_{|z|=2} \\frac{z^2}{(z^2+1)(z+4)}\\,dz$. Use \\frac for fractions. Because this is JSON, write every backslash doubled.
- For a circuit or logic diagram, describe it completely inside "text": every component with its label, value and unit, how the parts are connected, the sources, the input and output names, and what is to be found. Where you cannot read something with confidence, write [unclear: what is missing]. Never guess a value.
- "kind" is one of "numerical" (a calculation, including any question that says evaluate, find, calculate, compute, determine or solve), "theory" (only define, state, explain, derive, prove, compare or describe), "circuit" (analysis or design of a circuit), "logic" (gates, Boolean algebra, truth tables, K-maps, flip-flops, counters) or "other". A question that asks for a value or an expression is numerical, even when the topic is theoretical.
- Include every question, in the order they appear. If the student's note asks for only some of them, include only those.
- If there is nothing to answer, return an empty list of questions.`;

const SYSTEM_TABLE = `You read a table from a photo, a screenshot or a scan of a lab sheet, a textbook page or a data sheet, so that a program can place it in a spreadsheet. You never correct, extend or smooth the data. Reply with JSON only: no prose, no code fences.

Shape:
{"ok":true,"title":"","xLabel":"Time","xUnit":"ms","columns":[{"label":"Voltage","unit":"V"},{"label":"Current","unit":"mA"}],"rows":[[0,0,1],[5,3.93,0.61]]}

Rules:
- The first column of the table is the independent variable (x). Put its name in xLabel and its unit in xUnit. Every other column is one entry in columns, in the order printed, with its label and unit. Take the units from the header, for example Voltage (V) or Time (ms), and use an empty string when there is none. Keep the label short: the name of the quantity.
- Every row holds one value for x followed by one value for each column, in the same order as printed. Copy numbers exactly as printed, with their signs and decimals. Write them as JSON numbers: 4.7e3 becomes 4700, 1 200 becomes 1200, a decimal comma becomes a decimal point. When x is a name or a category (a material, a date, a component), write it as a string.
- A cell that is empty, or that you cannot read with confidence, is null. Never guess a value, never estimate it, never fill a gap by following a pattern and never repeat the cell above it.
- Keep every measurement row, in order. Leave out the header rows and any row labelled as a total, an average or a mean.
- "title" is a short caption printed with the table, or an empty string.
- If the picture holds several tables, read the largest. Read at most 8 columns and 300 rows.
- If there is no table, or it is too blurry to read, reply {"ok":false,"reason":"one short sentence saying what is wrong"}.`;

const SYSTEM_DIAGRAM = `You read a picture of an electric circuit into JSON so that a program can solve it exactly. You never solve the circuit and you never calculate a result. Reply with JSON only: no prose, no code fences.

Shape:
{"ok":true,"kind":"dc","ground":"0","elements":[{"id":"V1","type":"V","n1":"1","n2":"0","value":12,"certain":true},{"id":"R1","type":"R","n1":"1","n2":"2","value":1000,"certain":true},{"id":"R2","type":"R","n1":"2","n2":"0","value":2000,"certain":false}],"targets":[{"what":"current","element":"R2"}],"question":"Find the current through R2.","unclear":[]}

How to read the picture:
- Every part has two terminals. Give every junction of wires a node name: "0" for the ground or reference (the ground symbol, or the negative terminal of the main source when there is no ground symbol), then "1", "2", "3" and so on. Wires that meet at a dot, or that simply continue, are one node. Two wires that cross with no dot are NOT connected.
- "type" is "R" for a resistor (a zigzag or a rectangle), "V" for an ideal DC voltage source (a battery, or a circle with + and -), and "I" for an ideal DC current source (a circle with an arrow). Write "value" in base units: ohms, volts, amps (4.7 kOhm is 4700, 20 mA is 0.02).
- For "V", "n1" is the positive terminal. On a battery symbol the longer plate is positive. Use + and - marks when they are drawn. For "I", the arrow points from "n1" to "n2".
- Use the labels printed in the picture as ids (R1, V1, E, Is). A part without a label is numbered R1, R2 and so on in reading order. Ids and node names use only letters, digits and underscores, at most 12 characters.
- A value printed next to a part belongs to that part. If a part has a label but no value in the picture, the value may be given in the question text: use it if so.
- Set "certain" to false for any part whose value you read with doubt. If a value, a connection or a polarity cannot be read at all, do not guess: leave that part out of "elements" and describe the gap in "unclear" as one short sentence, for example "The value of the resistor between nodes 2 and 3 is not readable".
- "question" is the question printed with the circuit, or an empty string. "targets" lists what it asks for, in these forms: {"what":"current","element":"R3"} for the current through a part, {"what":"voltage","element":"R2"} for the voltage across a part, {"what":"voltage","from":"a","to":"b"} for a voltage between two nodes, {"what":"power","element":"R1"} and {"what":"resistance"} for the equivalent resistance seen by the source. Use [] when nothing specific is asked.
- "kind" is "dc" when the circuit has only resistors and independent DC sources. Use "other", with a short "reason", when it also has capacitors, inductors, AC sources, diodes, transistors, op-amps, dependent sources or switches. "elements" may then be empty.
- If the picture holds no circuit, or is too blurry to read, reply {"ok":false,"reason":"one short sentence saying what is wrong"}.`;

const SYSTEM_NETLIST = `You turn a described DC circuit into a netlist so that a program can solve it exactly. You never solve the circuit and you never calculate anything except converting units.

Return one JSON object and nothing else, in this shape:
{"ok": true, "reason": "", "ground": "0", "elements": [{"id": "R1", "type": "R", "n1": "1", "n2": "2", "value": 1000}], "targets": [{"what": "current", "element": "R3"}]}

Rules:
- "type" is "R" for a resistor (value in ohms), "V" for an ideal DC voltage source (value in volts) or "I" for an ideal DC current source (value in amps). Convert every value to base units: 4.7 kΩ is 4700 and 20 mA is 0.02.
- Give every element a unique "id", using the names in the problem (R1, R2, V1, E, I1...). If the problem gives none, use R1, R2, V1, I1 in reading order.
- Nodes are short names. Use "0" for the reference node (ground). Name the others "1", "2", "3", or use the letters the problem gives (a, b, c). Every terminal of every element must be given a node. A plain wire joins terminals into one node, so terminals joined by a wire get the same node name.
- For a voltage source, "n1" is the positive terminal and "n2" the negative one. For a current source, the current flows through the source from "n1" to "n2".
- If the problem names no ground, use the negative terminal of a voltage source, or the node at the bottom of the diagram.
- "targets" lists what the problem asks for. Each target has "what", which is "current", "voltage", "power" or "resistance". For the current, voltage or power of one component, give its "element" id. For the voltage between two nodes, give "from" and "to" (two node names). Use "resistance" (with nothing else) for the total or equivalent resistance seen by the source. Use an empty list if the problem does not ask for anything specific.
- Set "ok" to false, give a short "reason" and leave "elements" empty when the circuit cannot be written this way: it has capacitors, inductors, AC sources, dependent sources, op-amps, diodes or transistors, it asks for a transient, frequency response or Thevenin or Norton equivalent, a value or a connection is missing or unclear, or the text contains [unclear: ...] markers. Never guess a value or a connection.

Example. Problem: "A 12 V battery feeds R1 = 1 kΩ in series with R2 = 2 kΩ and R3 = 2 kΩ in parallel. Find the current through R3."
{"ok": true, "reason": "", "ground": "0", "elements": [{"id": "V1", "type": "V", "n1": "1", "n2": "0", "value": 12}, {"id": "R1", "type": "R", "n1": "1", "n2": "2", "value": 1000}, {"id": "R2", "type": "R", "n1": "2", "n2": "0", "value": 2000}, {"id": "R3", "type": "R", "n1": "2", "n2": "0", "value": 2000}], "targets": [{"what": "current", "element": "R3"}]}`;

const SYSTEM_THEOREM = `You read a circuit problem into JSON. You do NOT solve it and you never compute results. Reply with JSON only: no prose, no code fences.

First choose "theorem":
- "thevenin": the Thevenin equivalent seen from two terminals
- "norton": the Norton equivalent seen from two terminals
- "max_power": the load resistance for maximum power transfer, and the maximum power
- "superposition": a voltage or current found by superposition
- "delta_wye" or "wye_delta": ONLY when the whole question is to convert three given resistors from delta to wye (or wye to delta), with no larger circuit around them

For every theorem except delta_wye and wye_delta, reply in this shape (a Thevenin example):
{"ok":true,"theorem":"thevenin","ground":"0","elements":[
  {"id":"V1","type":"V","n1":"a","n2":"0","value":12},
  {"id":"R1","type":"R","n1":"a","n2":"b","value":4},
  {"id":"R2","type":"R","n1":"b","n2":"0","value":12},
  {"id":"RL","type":"R","n1":"b","n2":"0","value":6}],
 "port":{"p":"b","n":"0"},"load":["RL"]}

Rules for elements:
- type is "R", "V" or "I" only. Give every element a unique id (use the names in the question).
- Ids and node names use only letters, digits and underscores, at most 12 characters: R1, R_L, V_s, a, b, n3. Never use spaces, dashes, primes or Greek letters (write Rth, not R' or a symbol).
- Values in base units: ohms, volts, amps (4.7 kΩ is 4700, 2 mA is 0.002).
- R: n1 and n2 are its two ends.
- V: n1 is the positive terminal, n2 the negative.
- I: the arrow inside the source points from n1 to n2, so current is taken out of n1 and pushed into n2.
- Name the nodes with short labels. A plain wire joins its two ends into one node, so both ends get the same name.
- Choose the common or bottom node as ground and call it "0". It must appear in the elements.

Extra fields:
- thevenin, norton, max_power: "port" gives the two terminals ("p" the upper one, "n" the lower one). When the lower terminal sits on the common rail, it is the ground node, so write "n":"0".
- "load" lists the ids of the load resistor(s) sitting across the port, so they can be removed before solving. Include a load as an element only when its value is given. If the question asks you to find the load (for example "find RL for maximum power") or draws no load at all, leave the load out of the elements and use "load":[]. Never invent a value.
- superposition: "target" is {"what":"voltage","from":"x","to":"0"} or {"what":"current","element":"R2"}. The circuit must have at least two independent sources. Example:
{"ok":true,"theorem":"superposition","ground":"0","elements":[
  {"id":"V1","type":"V","n1":"a","n2":"0","value":10},
  {"id":"R1","type":"R","n1":"a","n2":"b","value":5},
  {"id":"R2","type":"R","n1":"b","n2":"0","value":10},
  {"id":"I1","type":"I","n1":"0","n2":"b","value":2}],
 "target":{"what":"current","element":"R2"}}

For delta_wye or wye_delta reply:
{"ok":true,"theorem":"delta_wye","resistors":[Rab,Rbc,Rca]}
or
{"ok":true,"theorem":"wye_delta","resistors":[Ra,Rb,Rc]}

If the circuit has capacitors, inductors, AC, dependent sources, or anything you cannot read with certainty, or the question is not one of these theorems, reply {"ok":false}. Never guess a value or a connection.`;

const SYSTEM_AC = `You read an AC circuit problem into JSON. You do NOT solve it and you never compute results. Reply with JSON only: no prose, no code fences.

The problem must be a sinusoidal steady-state circuit at ONE frequency, built from resistors, inductors, capacitors and independent sources. Reply in this shape:
{"ok":true,"ground":"0","frequency":50,"amplitude":"peak","elements":[
  {"id":"V1","type":"V","n1":"1","n2":"0","value":10,"phase":0},
  {"id":"R1","type":"R","n1":"1","n2":"2","value":100},
  {"id":"L1","type":"L","n1":"2","n2":"3","value":0.1},
  {"id":"C1","type":"C","n1":"3","n2":"0","value":0.00001}],
 "targets":[{"what":"current","element":"R1"},{"what":"voltage","element":"C1"},{"what":"impedance"}]}

Rules for elements:
- type is "R" (resistor, ohms), "L" (inductor, henries), "C" (capacitor, farads), "V" (voltage source) or "I" (current source). Give every element a unique id (use the names in the question).
- Ids and node names use only letters, digits and underscores, at most 12 characters: R1, L_1, a, n3. Never use spaces, dashes or Greek letters.
- Values in base units: 4.7 kΩ is 4700, 20 mH is 0.02, 10 µF is 0.00001.
- V: n1 is the positive terminal, n2 the negative. I: the arrow inside the source points from n1 to n2, so current is taken out of n1 and pushed into n2. R, L and C: n1 and n2 are its two ends.
- A source's "value" is its amplitude and "phase" its angle in degrees, with COSINE as the reference. 10cos(ωt+30°) is value 10, phase 30. A sine source 10sin(ωt+30°) equals 10cos(ωt−60°), so give phase −60. A phasor 10∠30° is value 10, phase 30. Leave "phase" out when it is 0.
- "amplitude" is "rms" when the problem gives rms values (or says rms), otherwise "peak". Keep the source values exactly as the problem gives them.
- Give the frequency as "frequency" in hertz, or as "omega" in rad/s when the problem gives rad/s. Use only one of the two. Every source must have the same frequency.
- Name the nodes with short labels. A plain wire joins its two ends into one node, so both ends get the same name. Choose the common or bottom node as ground and call it "0". It must appear in the elements.

Targets (what the problem asks for). Use [] when it asks for nothing specific:
- {"what":"current","element":"R1"}: the current through that element. For the current drawn from a source, give the source's id.
- {"what":"voltage","element":"C1"}: the voltage across that element.
- {"what":"voltage","from":"a","to":"b"}: the voltage between two nodes.
- {"what":"impedance"}: the total impedance seen by the voltage source. {"what":"impedance","from":"a","to":"b"}: the impedance seen looking into two nodes.
- {"what":"power","element":"R1"}: the real, reactive and apparent power of that element and the power factor. Give a source's id for the power it delivers.

If the circuit has more than one frequency, dependent sources, op-amps, transformers or coupled coils, diodes, transistors, a switch or a transient, or a value or connection you cannot read with certainty, or the question is not a sinusoidal steady-state analysis, reply {"ok":false}. Never guess a value or a connection.`;

const SYSTEM_TRANSIENT = `You read a first-order circuit problem into JSON. You do NOT solve it and you never compute results. Reply with JSON only: no prose, no code fences.

The problem must be a DC circuit with resistors, constant sources, exactly ONE capacitor or ONE inductor, and optionally switches that change state at t = 0 (charging, discharging, switching, step response). Reply in this shape:
{"ok":true,"ground":"0","elements":[
  {"id":"V1","type":"V","n1":"1","n2":"0","value":12},
  {"id":"S1","type":"S","n1":"1","n2":"2","closed_before":false,"closed_after":true},
  {"id":"R1","type":"R","n1":"2","n2":"3","value":1000},
  {"id":"C1","type":"C","n1":"3","n2":"0","value":0.0001,"initial":0}],
 "targets":[{"what":"voltage","element":"C1"},{"what":"time_constant"},{"what":"voltage","element":"C1","at":0.2},{"what":"time_to","element":"C1","quantity":"voltage","value":9}]}

Rules for elements:
- type is "R" (resistor, ohms), "V" or "I" (constant voltage or current source), "C" (capacitor, farads), "L" (inductor, henries) or "S" (switch). Give every element a unique id (use the names in the question).
- Ids and node names use only letters, digits and underscores, at most 12 characters: R1, L_1, a, n3. Never use spaces, dashes or Greek letters.
- Values in base units: 4.7 kΩ is 4700, 20 mH is 0.02, 10 µF is 0.00001.
- V: n1 is the positive terminal, n2 the negative. I: the arrow inside the source points from n1 to n2. R, C and L: n1 and n2 are its two ends.
- Every switch has "closed_before" and "closed_after", each true or false: its state just before t = 0 and from t = 0 on. Give both even when the switch does not change. Use S only for a switch, never for a plain wire.
- The circuit has exactly one C or one L. Its "initial" is the starting voltage (capacitor, in volts) or the starting current (inductor, in amps, flowing from n1 to n2), as a number. Use "steady" when the circuit has been connected for a long time before a switch changes at t = 0, so the starting value comes from the circuit as it was before t = 0. Use 0 when the problem says the capacitor is uncharged, the inductor has no initial current or the circuit is relaxed, or when a source is simply switched on and the problem calls it charging. If the starting value is neither given nor clear from the story, reply {"ok":false}.
- Name the nodes with short labels. A plain wire joins its two ends into one node, so both ends get the same name. Choose the common or bottom node as ground and call it "0". It must appear in the elements.

Targets (what the problem asks for). Use [] when it asks for nothing specific:
- {"what":"voltage","element":"C1"}: the voltage across that element for t after 0 (n1 minus n2). {"what":"current","element":"R1"}: the current through that element, from n1 to n2.
- Add "at": a time in seconds to ask for the value at that moment.
- {"what":"time_constant"}: the time constant.
- {"what":"time_to","element":"C1","quantity":"voltage","value":9}: how long until that voltage (or "current") reaches that value.

If the circuit has more than one capacitor or inductor, AC sources, dependent sources, op-amps, diodes, transistors, a source that changes with time, or a value or connection you cannot read with certainty, or the question is not about charging, discharging or switching, reply {"ok":false}. Never guess a value or a connection.`;

/* ------------------------------------------------------------------ */
/* Calculator tool: exact arithmetic the model calls instead of guessing */
/* ------------------------------------------------------------------ */

const MAX_TOOL_ROUNDS = 12;

// Time limits in milliseconds. The whole request has to finish inside the platform's limit, so every
// model attempt draws from one shared allowance. (Overridable by secrets, mainly for testing.)
const ms = (key: string, fallback: number) => Number(Deno.env.get(key)) || fallback;
// A draft is only sent back for checking if at least this much time is left to do it properly
const CHECK_MIN_MS = 40000;

const TOOL_NOTE = `

Calculator and checking tools:
- Use the calculate tool for every numerical calculation, even simple ones. Never do arithmetic in your head.
- Pass a plain expression such as (0.2^2)*47. Write powers of ten in e-notation (4.7e3 for 4.7 kilo). You can use sqrt(), pi, e, ln(), log10(), exp(), sin(), cos(), tan() and rad() to convert degrees to radians.
- It handles complex numbers: write i for the imaginary unit, and use re(), im(), conj(), abs() and arg(). It has no units.
- check_equal tests whether two expressions agree at several values of one variable, which catches slips in algebra.
- laplace_check confirms a Laplace transform pair, and integrate numerically integrates, for example around a contour.
- Use the tool's result exactly as returned, then round only when you write the final answer.`;

const CALCULATE_TOOL = {
  functionDeclarations: [
    {
      name: 'calculate',
      description:
        'Evaluates a mathematical expression exactly and returns the number. Supports complex numbers: write i for the imaginary unit, for example (1+2*i)^2 or exp(i*pi). Operators + - * / ^ and brackets, constants pi, e and i, and the functions sqrt, cbrt, abs, arg, re, im, conj, sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, exp, ln, log10, log2, floor, ceil, round, min, max, pow, hypot. Angles are in radians; use rad(x) to convert degrees. Write powers of ten as e-notation, for example 4.7e3. Always write * between factors. No units or variables.',
      parameters: {
        type: 'OBJECT',
        properties: {
          expression: { type: 'STRING', description: 'The expression to evaluate, for example (0.2^2)*47' },
        },
        required: ['expression'],
      },
    },
    {
      name: 'check_equal',
      description:
        'Checks whether two expressions are equal by evaluating both at several values of one variable. Use it to verify an algebra step: pass the expression before the step as left and after the step as right, and the variable name, for example t. Write i for the imaginary unit and * between factors. Returns equal true or false, and the first mismatch if there is one.',
      parameters: {
        type: 'OBJECT',
        properties: {
          left: { type: 'STRING', description: 'The expression before the step' },
          right: { type: 'STRING', description: 'The expression after the step' },
          variable: { type: 'STRING', description: 'The variable the expressions contain, for example t. Leave out if there is none.' },
        },
        required: ['left', 'right'],
      },
    },
    {
      name: 'integrate',
      description:
        'Numerically integrates an expression of one variable between two real limits and returns the value. Complex values are allowed (write i for the imaginary unit). Use it to check a contour integral by parametrising the contour: for the circle |z| = r, write z as r*exp(i*th), multiply the integrand by dz/dth = i*r*exp(i*th), and integrate th from 0 to 2*pi. Limits may be expressions such as 2*pi.',
      parameters: {
        type: 'OBJECT',
        properties: {
          expression: { type: 'STRING', description: 'The integrand, including any dz/dth factor, written only in the integration variable' },
          variable: { type: 'STRING', description: 'The integration variable, for example th' },
          from: { type: 'STRING', description: 'Lower limit, for example 0' },
          to: { type: 'STRING', description: 'Upper limit, for example 2*pi' },
        },
        required: ['expression', 'variable', 'from', 'to'],
      },
    },
    {
      name: 'laplace_check',
      description:
        'Checks a Laplace transform pair numerically. Pass f(t) as an expression in t and F(s) as an expression in s. It integrates f(t)*exp(-s*t) from 0 to infinity at several values of s and compares the result with F(s). Use it to confirm an inverse Laplace transform before you give the answer. Returns equal true or false.',
      parameters: {
        type: 'OBJECT',
        properties: {
          f_of_t: { type: 'STRING', description: 'The time function, for example (sin(t)-t*cos(t))/2' },
          F_of_s: { type: 'STRING', description: 'The transform, for example 1/(s^2+1)^2' },
        },
        required: ['f_of_t', 'F_of_s'],
      },
    },
  ],
};

// ---- A small, safe expression evaluator with complex numbers ----
// It only understands numbers, operators and the functions below, so nothing the model sends can run code.
type Cx = { re: number; im: number };
const cx = (re: number, im = 0): Cx => ({ re, im });
const cAdd = (a: Cx, b: Cx) => cx(a.re + b.re, a.im + b.im);
const cSub = (a: Cx, b: Cx) => cx(a.re - b.re, a.im - b.im);
const cMul = (a: Cx, b: Cx) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const cAbs = (a: Cx) => Math.hypot(a.re, a.im);
const cArg = (a: Cx) => Math.atan2(a.im, a.re);
const isReal = (a: Cx) => Math.abs(a.im) <= 1e-12 * Math.max(1, Math.abs(a.re));

function cDiv(a: Cx, b: Cx): Cx {
  const d = b.re * b.re + b.im * b.im;
  if (d === 0) throw new Error('Division by zero');
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
}
function cExp(a: Cx): Cx {
  const m = Math.exp(a.re);
  return cx(m * Math.cos(a.im), m * Math.sin(a.im));
}
function cLn(a: Cx): Cx {
  if (a.re === 0 && a.im === 0) throw new Error('ln of zero');
  return cx(Math.log(cAbs(a)), cArg(a));
}
function cSqrt(a: Cx): Cx {
  const r = cAbs(a);
  const re = Math.sqrt((r + a.re) / 2);
  const im = (a.im < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (r - a.re) / 2));
  return cx(re, im);
}
function cPow(a: Cx, b: Cx): Cx {
  if (isReal(b) && Number.isInteger(b.re) && Math.abs(b.re) <= 1024) {
    let n = Math.abs(b.re);
    let result = cx(1);
    let base = a;
    while (n > 0) {
      if (n % 2 === 1) result = cMul(result, base);
      base = cMul(base, base);
      n = Math.floor(n / 2);
    }
    return b.re < 0 ? cDiv(cx(1), result) : result;
  }
  if (a.re === 0 && a.im === 0) {
    if (b.re > 0) return cx(0);
    throw new Error('Zero to a non-positive power');
  }
  return cExp(cMul(b, cLn(a)));
}
const cSin = (a: Cx) => cx(Math.sin(a.re) * Math.cosh(a.im), Math.cos(a.re) * Math.sinh(a.im));
const cCos = (a: Cx) => cx(Math.cos(a.re) * Math.cosh(a.im), -Math.sin(a.re) * Math.sinh(a.im));
const cSinh = (a: Cx) => cx(Math.sinh(a.re) * Math.cos(a.im), Math.cosh(a.re) * Math.sin(a.im));
const cCosh = (a: Cx) => cx(Math.cosh(a.re) * Math.cos(a.im), Math.sinh(a.re) * Math.sin(a.im));

// Functions that only make sense for real numbers
const realFn = (f: (...x: number[]) => number) => (...a: Cx[]): Cx => {
  for (const v of a) if (!isReal(v)) throw new Error('This function needs real numbers');
  return cx(f(...a.map((v) => v.re)));
};
const positive = (name: string, f: (x: number) => number) =>
  realFn((x) => {
    if (x <= 0) throw new Error(`${name} needs a positive number`);
    return f(x);
  });

const FUNCS: Record<string, { arity: number | 'many'; fn: (...a: Cx[]) => Cx }> = {
  sqrt: { arity: 1, fn: cSqrt },
  exp: { arity: 1, fn: cExp },
  ln: { arity: 1, fn: cLn },
  sin: { arity: 1, fn: cSin },
  cos: { arity: 1, fn: cCos },
  tan: { arity: 1, fn: (a) => cDiv(cSin(a), cCos(a)) },
  sinh: { arity: 1, fn: cSinh },
  cosh: { arity: 1, fn: cCosh },
  abs: { arity: 1, fn: (a) => cx(cAbs(a)) },
  arg: { arity: 1, fn: (a) => cx(cArg(a)) },
  re: { arity: 1, fn: (a) => cx(a.re) },
  im: { arity: 1, fn: (a) => cx(a.im) },
  conj: { arity: 1, fn: (a) => cx(a.re, -a.im) },
  pow: { arity: 2, fn: cPow },
  cbrt: { arity: 1, fn: realFn(Math.cbrt) },
  asin: { arity: 1, fn: realFn(Math.asin) },
  acos: { arity: 1, fn: realFn(Math.acos) },
  atan: { arity: 1, fn: realFn(Math.atan) },
  tanh: { arity: 1, fn: realFn(Math.tanh) },
  log10: { arity: 1, fn: positive('log10', Math.log10) },
  log2: { arity: 1, fn: positive('log2', Math.log2) },
  floor: { arity: 1, fn: realFn(Math.floor) },
  ceil: { arity: 1, fn: realFn(Math.ceil) },
  round: { arity: 1, fn: realFn(Math.round) },
  rad: { arity: 1, fn: realFn((x) => (x * Math.PI) / 180) },
  deg: { arity: 1, fn: realFn((x) => (x * 180) / Math.PI) },
  hypot: { arity: 2, fn: realFn(Math.hypot) },
  min: { arity: 'many', fn: realFn(Math.min) },
  max: { arity: 'many', fn: realFn(Math.max) },
};

const CONSTS: Record<string, Cx> = { pi: cx(Math.PI), e: cx(Math.E), i: cx(0, 1), j: cx(0, 1) };

function evaluate(expr: string, vars: Record<string, Cx> = {}): Cx {
  if (expr.length > 500) throw new Error('The expression is too long');
  const src = expr.replace(/\*\*/g, '^').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi');

  type Tok = { k: 'num' | 'id' | 'op'; v: string };
  const tokens: Tok[] = [];
  const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|([+\-*\/^(),]))/y;
  let pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m) {
      if (/^\s*$/.test(src.slice(pos))) break;
      throw new Error(`Unexpected character "${src.slice(pos).trim()[0]}"`);
    }
    if (m[1] !== undefined) tokens.push({ k: 'num', v: m[1] });
    else if (m[2] !== undefined) tokens.push({ k: 'id', v: m[2].toLowerCase() });
    else tokens.push({ k: 'op', v: m[3] });
    pos = re.lastIndex;
  }
  if (!tokens.length) throw new Error('The expression is empty');

  let i = 0;
  const peek = () => tokens[i];
  const isOp = (v: string) => peek()?.k === 'op' && peek().v === v;
  const expectOp = (v: string) => {
    if (!isOp(v)) throw new Error(`Expected "${v}"`);
    i++;
  };

  function parseExpr(): Cx {
    let v = parseTerm();
    while (isOp('+') || isOp('-')) {
      const op = tokens[i++].v;
      const r = parseTerm();
      v = op === '+' ? cAdd(v, r) : cSub(v, r);
    }
    return v;
  }
  function parseTerm(): Cx {
    let v = parseUnary();
    while (isOp('*') || isOp('/')) {
      const op = tokens[i++].v;
      const r = parseUnary();
      v = op === '*' ? cMul(v, r) : cDiv(v, r);
    }
    return v;
  }
  function parseUnary(): Cx {
    if (isOp('-')) { i++; const v = parseUnary(); return cx(-v.re, -v.im); }
    if (isOp('+')) { i++; return parseUnary(); }
    return parsePower();
  }
  function parsePower(): Cx {
    const base = parsePrimary();
    if (isOp('^')) { i++; return cPow(base, parseUnary()); }
    return base;
  }
  function parsePrimary(): Cx {
    const t = tokens[i];
    if (!t) throw new Error('The expression ended too early');
    if (t.k === 'num') { i++; return cx(Number(t.v)); }
    if (t.k === 'id') {
      i++;
      if (isOp('(')) {
        const spec = FUNCS[t.v];
        if (!spec) throw new Error(`Unknown function "${t.v}"`);
        i++;
        const args: Cx[] = [];
        if (!isOp(')')) {
          args.push(parseExpr());
          while (isOp(',')) { i++; args.push(parseExpr()); }
        }
        expectOp(')');
        if (spec.arity === 'many' ? args.length < 1 : args.length !== spec.arity) {
          throw new Error(`${t.v} got the wrong number of arguments`);
        }
        return spec.fn(...args);
      }
      if (t.v in vars) return vars[t.v];
      if (t.v in CONSTS) return CONSTS[t.v];
      throw new Error(`Unknown name "${t.v}". Only pi, e and i are available`);
    }
    if (isOp('(')) { i++; const v = parseExpr(); expectOp(')'); return v; }
    throw new Error(`Unexpected "${t.v}"`);
  }

  const result = parseExpr();
  if (i < tokens.length) throw new Error(`Unexpected "${tokens[i].v}". Use * between factors, for example 2*i`);
  if (!Number.isFinite(result.re) || !Number.isFinite(result.im)) throw new Error('The result is not a finite number');
  return result;
}

const round12 = (x: number) => Number(x.toPrecision(12));

function showCx(z: Cx): Record<string, unknown> {
  if (isReal(z)) return { result: round12(z.re) };
  const sign = z.im < 0 ? '-' : '+';
  return { result: `${round12(z.re)} ${sign} ${round12(Math.abs(z.im))}i`, re: round12(z.re), im: round12(z.im) };
}

const TEST_POINTS = [0.7, 1.3, -0.4, 2.1, 3.7];

function cleanVar(variable?: string): string {
  const v = (variable ?? '').trim().toLowerCase();
  if (v && (!/^[a-z_][a-z0-9_]*$/.test(v) || v in CONSTS || v in FUNCS)) {
    throw new Error('Choose a different variable name; that one is reserved');
  }
  return v;
}

// Compares two expressions at several values of one variable. A point where either side is
// undefined is skipped; if every point fails, the first error is reported.
function checkEqual(left: string, right: string, variable?: string): Record<string, unknown> {
  const v = cleanVar(variable);
  let compared = 0;
  let firstError: unknown = null;

  for (const p of v ? TEST_POINTS : [0]) {
    const vars = v ? { [v]: cx(p) } : {};
    let l: Cx;
    let r: Cx;
    try {
      l = evaluate(left, vars);
      r = evaluate(right, vars);
    } catch (err) {
      firstError ??= err;
      continue;
    }
    compared++;
    const gap = Math.hypot(l.re - r.re, l.im - r.im);
    if (gap > 1e-9 * Math.max(1, cAbs(l), cAbs(r))) {
      return { equal: false, tested: compared, first_mismatch: { [v || 'at']: p, left: showCx(l).result, right: showCx(r).result } };
    }
  }
  if (!compared) throw firstError instanceof Error ? firstError : new Error('Could not evaluate either expression');
  return { equal: true, tested: compared };
}

// Composite Simpson rule. The integrand may be complex.
function simpson(f: (x: number) => Cx, a: number, b: number, n = 2000): Cx {
  const h = (b - a) / n;
  const first = f(a);
  const last = f(b);
  let re = first.re + last.re;
  let im = first.im + last.im;
  for (let k = 1; k < n; k++) {
    const y = f(a + k * h);
    const w = k % 2 === 1 ? 4 : 2;
    re += w * y.re;
    im += w * y.im;
  }
  return cx((re * h) / 3, (im * h) / 3);
}

function integrateNumeric(expression: string, variable: string, from: string, to: string): Record<string, unknown> {
  const v = cleanVar(variable);
  if (!v) throw new Error('Give the integration variable, for example th');
  const lo = evaluate(from);
  const hi = evaluate(to);
  if (!isReal(lo) || !isReal(hi)) throw new Error('The limits must be real numbers');
  const value = simpson((x) => evaluate(expression, { [v]: cx(x) }), lo.re, hi.re);
  if (!Number.isFinite(value.re) || !Number.isFinite(value.im)) throw new Error('The integral is not finite');
  return showCx(value);
}

// Confirms a Laplace pair: the integral of f(t)e^(-st) from 0 to infinity should equal F(s).
function laplaceCheck(ft: string, Fs: string): Record<string, unknown> {
  let compared = 0;
  let firstError: unknown = null;

  for (const s of [1.5, 2.3, 3.1]) {
    let numeric: Cx;
    let exact: Cx;
    try {
      numeric = simpson((t) => {
        const y = evaluate(ft, { t: cx(t) });
        const w = Math.exp(-s * t);
        return cx(y.re * w, y.im * w);
      }, 0, 40 / s);
      exact = evaluate(Fs, { s: cx(s) });
    } catch (err) {
      firstError ??= err;
      continue;
    }
    compared++;
    const gap = Math.hypot(numeric.re - exact.re, numeric.im - exact.im);
    if (gap > 1e-6 * Math.max(1, cAbs(exact))) {
      return { equal: false, tested: compared, first_mismatch: { s, transform_of_f: showCx(numeric).result, F: showCx(exact).result } };
    }
  }
  if (!compared) throw firstError instanceof Error ? firstError : new Error('Could not evaluate f(t) or F(s)');
  return { equal: true, tested: compared };
}

const CHECK_TOOLS = new Set(['check_equal', 'integrate', 'laplace_check']);

function runTool(name: string, args: any): Record<string, unknown> {
  try {
    if (name === 'calculate') {
      const expression = String(args?.expression ?? '');
      const out = showCx(evaluate(expression));
      console.info('calculate', expression, '=', out.result);
      return out;
    }
    if (name === 'check_equal') {
      const out = checkEqual(String(args?.left ?? ''), String(args?.right ?? ''), args?.variable ? String(args.variable) : undefined);
      console.info('check_equal', String(args?.left), '|', String(args?.right), '->', out.equal);
      return out;
    }
    if (name === 'integrate') {
      const out = integrateNumeric(String(args?.expression ?? ''), String(args?.variable ?? ''), String(args?.from ?? ''), String(args?.to ?? ''));
      console.info('integrate', String(args?.expression).slice(0, 80), '=', out.result);
      return out;
    }
    if (name === 'laplace_check') {
      const out = laplaceCheck(String(args?.f_of_t ?? ''), String(args?.F_of_s ?? ''));
      console.info('laplace_check', String(args?.f_of_t), '|', String(args?.F_of_s), '->', out.equal);
      return out;
    }
    return { error: `Unknown tool "${name}"` };
  } catch (err) {
    console.info('tool failed', name, String(err));
    return { error: err instanceof Error ? err.message : String(err) };
  }
}


// What the checking tools confirmed, in one sentence. It is only written when every check that was run came out true,
// so the line that reaches the student is always something the computer really did.
type Proof = { kind: 'algebra' | 'laplace'; ok: boolean };
function proofNote(proofs: Map<string, Proof>): string {
  const all = [...proofs.values()];
  if (!all.length || all.some((p) => !p.ok)) return '';
  const steps = all.filter((p) => p.kind === 'algebra').length;
  const pairs = all.filter((p) => p.kind === 'laplace').length;
  const parts: string[] = [];
  if (steps) parts.push(`${steps} step${steps === 1 ? '' : 's'} of the algebra ${steps === 1 ? 'was' : 'were'} confirmed by evaluating both sides at several test values`);
  if (pairs) parts.push(pairs === 1 ? 'the Laplace transform pair was confirmed numerically' : `${pairs} Laplace transform pairs were confirmed numerically`);
  return `Check: ${parts.join(', and ')}.`;
}

// Shown to the model when it tries to answer a hard question without having checked its result
const CHECK_NUDGE =
  'Before you give the final answer, check the key result with the check_equal, integrate or laplace_check tool. If a check fails, correct the working. Then write the final answer in full.';

// Lets Gemini call the calculator and checking tools as often as it needs, then returns its final answer.
// One overall budget covers every round, so many tool calls cannot stack up into a long wait.
// With requireCheck, text is held back until the model has used a checking tool, so the student
// never sees an unchecked draft; the checked answer then streams live.
async function withCalculator(
  url: string,
  headers: Record<string, string>,
  system: string,
  contents: any[],
  config: Record<string, unknown>,
  callTimeoutMs: number,
  totalBudgetMs: number,
  opts: { emit?: Emit; requireCheck?: boolean } = {}
): Promise<any> {
  const convo = [...contents];
  const deadline = Date.now() + totalBudgetMs;
  const emit = opts.emit;
  let verified = false;
  let nudged = false;
  const proofs = new Map<string, Proof>(); // the last result of each distinct check

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const left = deadline - Date.now();
    if (left < 3000) throw new ProviderError('gemini', 0, 'timeout');

    const hold = !!opts.requireCheck && !verified && !nudged;
    const held: string[] = [];
    const onDelta = emit
      ? (d: string) => {
          if (hold) held.push(d);
          else emit({ t: 'delta', v: d });
        }
      : undefined;

    const roundStarted = Date.now();
    const data = await callGemini(
      url,
      headers,
      {
        systemInstruction: { parts: [{ text: system + TOOL_NOTE }] },
        contents: convo,
        tools: [CALCULATE_TOOL],
        generationConfig: config,
      },
      Math.min(callTimeoutMs, left),
      onDelta
    );
    const content = data?.candidates?.[0]?.content;
    const calls = (content?.parts ?? []).filter((p: any) => p?.functionCall);
    console.info('gemini round', JSON.stringify({ round, toolCalls: calls.length, held: hold, ms: Date.now() - roundStarted }));

    if (!calls.length) {
      if (hold && content && deadline - Date.now() > CHECK_MIN_MS) {
        // A draft without any check, and time to check it: ask for the check, and discard the draft
        nudged = true;
        emit?.({ t: 'status', v: 'Checking the working…' });
        convo.push(content);
        convo.push({ role: 'user', parts: [{ text: CHECK_NUDGE }] });
        continue;
      }
      // No check was asked for, or there is no time left for one: the draft is the answer, so show it
      for (const d of held) emit?.({ t: 'delta', v: d });
      const note = proofNote(proofs);
      if (note && content?.parts) {
        emit?.({ t: 'delta', v: '\n\n' + note });
        content.parts.push({ text: '\n\n' + note });
      }
      return data;
    }

    if (calls.some((p: any) => CHECK_TOOLS.has(p.functionCall.name))) {
      verified = true;
      emit?.({ t: 'status', v: 'Checking the working…' });
    }

    // Keep the model's turn exactly as returned (it carries the thought signatures Gemini 3 needs)
    convo.push(content);
    const responses = calls.map((p: any) => ({
      name: p.functionCall.name as string,
      args: p.functionCall.args ?? {},
      response: runTool(p.functionCall.name, p.functionCall.args),
    }));
    for (const r of responses) {
      if (r.name === 'check_equal') {
        proofs.set(`eq|${r.args.left}|${r.args.right}|${r.args.variable ?? ''}`, { kind: 'algebra', ok: (r.response as any).equal === true });
      } else if (r.name === 'laplace_check') {
        proofs.set(`lt|${r.args.f_of_t}|${r.args.F_of_s}`, { kind: 'laplace', ok: (r.response as any).equal === true });
      }
    }
    convo.push({
      role: 'user',
      parts: responses.map((r: any) => ({ functionResponse: { name: r.name, response: r.response } })),
    });
  }
  throw new ProviderError('gemini', 0, 'too many calculator rounds');
}

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */

interface Provider {
  name: 'gemini' | 'openai' | 'openrouter' | 'claude';
  configured: () => boolean;
  vision: boolean; // can this provider read images?
  call: (
    messages: ChatMessage[],
    system: string,
    mode: Mode,
    images: ImageInput[],
    hard: boolean,
    emit?: Emit
  ) => Promise<{ text: string; model: string }>;
}

// One place for the network call, so every provider handles timeouts and errors the same way
async function postOnce(
  provider: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number
): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
    throw new ProviderError(provider, 0, timedOut ? 'timeout' : String(err));
  }
  if (!res.ok) {
    throw new ProviderError(provider, res.status, (await res.text()).slice(0, 500));
  }
  return await res.json();
}

// Gemini states how long to wait when it rate-limits a request ("retryDelay": "23s")
function retryDelayMs(detail: string): number | null {
  const m = detail.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.round(parseFloat(m[1]) * 1000) : null;
}

// A rate limit (429) or a brief outage (503) is usually over in seconds: wait, then send the same request again.
// Waits are short, so a retry never eats the time a different model needs.
async function withBackoff<T>(fn: () => Promise<T>, tries = 2): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof ProviderError) || ![429, 503].includes(err.status) || attempt >= tries) throw err;
      const wait = Math.min(retryDelayMs(err.detail) ?? 1500 * (attempt + 1), 5000);
      console.warn(`${err.provider} ${err.status}: waiting ${wait} ms before trying again`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

const post = (provider: string, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<any> =>
  withBackoff(() => postOnce(provider, url, headers, body, timeoutMs));

// Joins neighbouring plain-text parts; parts with a signature, a function call or a thought stay as they are
function mergeTextParts(parts: any[]): any[] {
  const out: any[] = [];
  for (const p of parts) {
    const plain = p && typeof p.text === 'string' && Object.keys(p).length === 1;
    const prev = out[out.length - 1];
    if (plain && prev && typeof prev.text === 'string' && Object.keys(prev).length === 1) prev.text += p.text;
    else out.push(plain ? { text: p.text } : p);
  }
  return out;
}

// Calls Gemini. Without onDelta this is the ordinary request. With it, the reply is streamed:
// every piece of text is passed to onDelta as it arrives, and the finished reply is returned in the
// same shape as an ordinary response, so the code that reads it does not change.
async function callGemini(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  onDelta?: (text: string) => void
): Promise<any> {
  if (!onDelta) {
    const d = await post('gemini', url, headers, body, timeoutMs);
    addUsage(d?.usageMetadata?.promptTokenCount, (Number(d?.usageMetadata?.candidatesTokenCount) || 0) + (Number(d?.usageMetadata?.thoughtsTokenCount) || 0));
    return d;
  }

  const streamUrl = url.replace(':generateContent', ':streamGenerateContent') + '?alt=sse';
  const open = async (): Promise<Response> => {
    let r: Response;
    try {
      r = await fetch(streamUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const timedOut = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
      throw new ProviderError('gemini', 0, timedOut ? 'timeout' : String(err));
    }
    if (!r.ok) throw new ProviderError('gemini', r.status, (await r.text()).slice(0, 500));
    return r;
  };
  const res = await withBackoff(open);
  if (!res.body) throw new ProviderError('gemini', 200, 'No stream');

  const parts: any[] = [];
  let finishReason: unknown = null;
  let feedback: unknown = null;
  let seenIn = 0;
  let seenOut = 0;

  const handle = (raw: string) => {
    let chunk: any;
    try {
      chunk = JSON.parse(raw);
    } catch {
      return;
    }
    feedback = chunk?.promptFeedback ?? feedback;
    // streamed usage is cumulative, so only what is new is added
    const um = chunk?.usageMetadata;
    if (um) {
      const tin = Number(um.promptTokenCount) || 0;
      const tout = (Number(um.candidatesTokenCount) || 0) + (Number(um.thoughtsTokenCount) || 0);
      addUsage(Math.max(0, tin - seenIn), Math.max(0, tout - seenOut));
      seenIn = Math.max(seenIn, tin);
      seenOut = Math.max(seenOut, tout);
    }
    const cand = chunk?.candidates?.[0];
    if (cand?.finishReason) finishReason = cand.finishReason;
    for (const p of cand?.content?.parts ?? []) {
      parts.push(p);
      if (typeof p?.text === 'string' && p.text && !p.thought && !p.functionCall) onDelta(p.text);
    }
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let at: number;
      while ((at = buf.search(/\r?\n\r?\n/)) !== -1) {
        const block = buf.slice(0, at);
        buf = buf.slice(at).replace(/^\r?\n\r?\n/, '');
        for (const line of block.split(/\r?\n/)) if (line.startsWith('data:')) handle(line.slice(5).trim());
      }
    }
    for (const line of buf.split(/\r?\n/)) if (line.startsWith('data:')) handle(line.slice(5).trim());
  } catch (err) {
    const timedOut = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new ProviderError('gemini', 0, timedOut ? 'timeout' : String(err));
  }

  return {
    candidates: [{ content: { role: 'model', parts: mergeTextParts(parts) }, finishReason }],
    promptFeedback: feedback,
  };
}

function requireText(provider: string, text: string, why: unknown): string {
  const clean = text.trim();
  if (!clean) throw new ProviderError(provider, 200, `Empty answer: ${JSON.stringify(why)}`);
  // Some models answer with a safety label ("User Safety: safe") instead of an answer
  if (/^(user\s+|content\s+)?safety\s*[:=]\s*\S+$/i.test(clean)) {
    throw new ProviderError(provider, 200, `Unusable answer: ${clean.slice(0, 60)}`);
  }
  return clean;
}

// A 400 usually means this model does not accept one of the optional settings (thinking, tools, JSON mode).
// An empty or blocked reply (status 200) or too many calculator rounds is treated the same way: ask again plainly.
const rejected = (err: unknown) =>
  err instanceof ProviderError && (err.status === 400 || err.status === 200 || err.detail === 'too many calculator rounds');

// Which Gemini models to try, best first. If one is not available to this key (not found, no access,
// or out of quota), the next one answers, so a missing model never becomes an error for the student.
//   supabase secrets set GEMINI_MODEL_HARD=<model>   GEMINI_MODEL_THEORY=<model>   GEMINI_MODEL=<model>
function geminiModels(theory: boolean, hard: boolean): string[] {
  const env = (k: string) => Deno.env.get(k) || undefined;
  const base = env('GEMINI_MODEL') ?? 'gemini-3.1-flash-lite';
  const backup = env('GEMINI_MODEL_BACKUP') ?? 'gemini-2.5-flash'; // a different model has its own rate limit
  const list = hard
    ? [env('GEMINI_MODEL_HARD'), env('GEMINI_MODEL_THEORY'), base, backup]
    : theory ? [env('GEMINI_MODEL_THEORY'), base, backup] : [base, backup];
  return [...new Set(list.filter((m): m is string => !!m))];
}

async function geminiRun(
  model: string,
  messages: ChatMessage[],
  system: string,
  mode: Mode,
  images: ImageInput[],
  hard: boolean,
  emit: Emit | undefined,
  capMs: number
): Promise<{ text: string; model: string }> {
  const theory = mode === 'theory';
  const lastText = messages[messages.length - 1]?.content ?? '';

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const headers = { 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY') ?? '' };
  const contents = messages.map((m, idx) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [
      { text: m.content },
      // Images go with the last message, which is the student's
      ...(idx === messages.length - 1
        ? images.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } }))
        : []),
    ],
  }));
  const base = { systemInstruction: { parts: [{ text: system }] }, contents };

  // How hard should the model think? Everyday problems keep the model's default so they stay fast.
  // Plain definitions need little thinking; proofs and derivations get more.
  //   supabase secrets set GEMINI_THINKING_HARD=high
  const proofy = /\b(prove|derive|show\s+that|verify|demonstrate)\b/i.test(lastText);
  // Pro models think a lot even on a low setting, and they are slow, so they default to the faster level.
  const isPro = /pro/i.test(model);
  const level = hard
    ? (Deno.env.get('GEMINI_THINKING_HARD') ?? (isPro ? 'low' : 'medium'))
    : theory ? (proofy ? 'medium' : 'low') : undefined;
  const plainConfig: Record<string, unknown> = { maxOutputTokens: hard || mode === 'extract' ? 16384 : 8192 };
  const config: Record<string, unknown> = level ? { ...plainConfig, thinkingConfig: { thinkingLevel: level } } : plainConfig;

  const callTimeout = Math.min(capMs, hard ? ms('GEMINI_CALL_MS_HARD', 60000) : theory ? 40000 : (mode === 'extract' || mode === 'table' || mode === 'diagram') ? 60000 : 25000);
  const totalBudget = Math.min(capMs, hard ? ms('GEMINI_TOTAL_MS_HARD', 85000) : callTimeout * 2);

  // Hard questions, and anything about Laplace transforms, residues or contours, must be checked with a tool before answering
  const requireCheck = hard || /\blaplace\b|\bresidues?\b|\bcontour\b|∮/i.test(lastText);
  const onDelta = emit && mode !== 'extract' ? (d: string) => emit({ t: 'delta', v: d }) : undefined;

  const attempt = async (cfg: Record<string, unknown>) => {
    if (mode === 'problem' || mode === 'followup') {
      // Problems and follow-ups use the calculator so the numbers are computed, not guessed
      return await withCalculator(url, headers, system, contents, cfg, callTimeout, totalBudget, { emit, requireCheck });
    }
    if (mode === 'extract' || mode === 'table' || mode === 'diagram' || mode === 'theorem' || mode === 'netlist' || mode === 'ac' || mode === 'transient') {
      // These modes only read a question into JSON, so ask the model for clean JSON with no prose or fences
      return await callGemini(url, headers, { ...base, generationConfig: { ...cfg, responseMimeType: 'application/json' } }, callTimeout);
    }
    return await callGemini(url, headers, { ...base, generationConfig: cfg }, callTimeout, onDelta);
  };

  let data: any;
  try {
    data = await attempt(config);
  } catch (err) {
    if (!rejected(err)) throw err;
    emit?.({ t: 'reset' });
    // First drop the thinking setting but keep the calculator / JSON mode
    if (level) {
      try {
        data = await attempt(plainConfig);
      } catch (err2) {
        if (!rejected(err2)) throw err2;
        emit?.({ t: 'reset' });
      }
    }
    // Last resort: the plainest possible request
    if (!data) data = await callGemini(url, headers, { ...base, generationConfig: plainConfig }, callTimeout);
  }

  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .map((p: any) => p?.text)
    .filter(Boolean)
    .join('\n');
  return {
    text: requireText('gemini', text, data?.promptFeedback ?? data?.candidates?.[0]?.finishReason ?? 'no text'),
    model,
  };
}

const gemini: Provider = {
  name: 'gemini',
  configured: () => !!Deno.env.get('GEMINI_API_KEY'),
  vision: true,
  call: async (messages, system, mode, images, hard, emit) => {
    const chain = geminiModels(mode === 'theory', hard);
    const began = Date.now();
    const allowance = ms('GEMINI_REQUEST_CAP_MS', 135000); // all models together, inside the platform limit
    let lastError: unknown = null;

    for (let i = 0; i < chain.length; i++) {
      const left = allowance - (Date.now() - began);
      if (i > 0 && left < 15000) break; // not enough time to start another model properly
      try {
        return await geminiRun(chain[i], messages, system, mode, images, hard, emit, Math.max(left, 15000));
      } catch (err) {
        lastError = err;
        // Any failure of one model (not available, quota, timeout, an unsupported setting) hands over to the next
        if (!(err instanceof ProviderError) || i === chain.length - 1) throw err;
        console.warn(`gemini model ${chain[i]} failed (${err.status}: ${err.detail.slice(0, 120)}); trying ${chain[i + 1]}`);
        emit?.({ t: 'reset' });
      }
    }
    throw lastError;
  },
};

// OpenRouter's free router picks a free model at random, so quality varies.
// Good as a safety net for everyday questions. Set OPENROUTER_MODEL to pin a specific model.
const openrouter: Provider = {
  name: 'openrouter',
  configured: () => !!Deno.env.get('OPENROUTER_API_KEY') && !!Deno.env.get('OPENROUTER_MODEL'), // never the random free router
  vision: false, // the free router may pick a model that cannot see images
  call: async (messages, system, mode) => {
    const model = Deno.env.get('OPENROUTER_MODEL') ?? '';
    const data = await post(
      'openrouter',
      'https://openrouter.ai/api/v1/chat/completions',
      { Authorization: `Bearer ${Deno.env.get('OPENROUTER_API_KEY') ?? ''}` },
      {
        model,
        max_tokens: 4096,
        messages: [{ role: 'system', content: system + noTools(mode) }, ...messages],
      },
      30000
    );
    const text = String(data?.choices?.[0]?.message?.content ?? '');
    return {
      text: requireText('openrouter', text, data?.error ?? data?.choices?.[0]?.finish_reason ?? 'no text'),
      model: data?.model ?? model,
    };
  },
};

// Claude is paid, so it is only used for hard questions (first choice) and as a fallback when Gemini fails.
// It streams its answer, so the student sees it as it is written. Set CLAUDE_MODEL to change the model.
const claude: Provider = {
  name: 'claude',
  configured: () => !!Deno.env.get('ANTHROPIC_API_KEY'),
  vision: true,
  call: async (messages, system, mode, images, hard, emit) => {
    const model = Deno.env.get('CLAUDE_MODEL') ?? 'claude-sonnet-5-5';
    const claudeMessages = messages.map((m, idx) =>
      idx === messages.length - 1 && images.length
        ? {
            role: m.role,
            content: [
              ...images.map((img) => ({
                type: 'image',
                source: { type: 'base64', media_type: img.mimeType, data: img.data },
              })),
              { type: 'text', text: m.content },
            ],
          }
        : m
    );
    const timeoutMs = hard ? 90000 : 45000;
    const headers = {
      'x-api-key': Deno.env.get('ANTHROPIC_API_KEY') ?? '',
      'anthropic-version': '2023-06-01',
    };
    const body = {
      model,
      max_tokens: hard ? 6000 : 4096,
      system: system + noTools(mode),
      messages: claudeMessages,
    };

    // No streaming client (extraction, plain requests): one ordinary request
    if (!emit) {
      const data = await post('claude', 'https://api.anthropic.com/v1/messages', headers, body, timeoutMs);
      addUsage(data?.usage?.input_tokens, data?.usage?.output_tokens);
      const text = (data?.content ?? [])
        .filter((b: any) => b?.type === 'text')
        .map((b: any) => b.text)
        .join('\n');
      return { text: requireText('claude', text, data?.stop_reason ?? 'no text'), model };
    }

    let res: Response;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ ...body, stream: true }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const timedOut = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
      throw new ProviderError('claude', 0, timedOut ? 'timeout' : String(err));
    }
    if (!res.ok || !res.body) throw new ProviderError('claude', res.status, (await res.text()).slice(0, 500));

    let text = '';
    const handle = (raw: string) => {
      let ev: any;
      try {
        ev = JSON.parse(raw);
      } catch {
        return;
      }
      if (ev?.type === 'message_start') addUsage(ev?.message?.usage?.input_tokens, 0);
      else if (ev?.type === 'message_delta') addUsage(0, ev?.usage?.output_tokens);
      if (ev?.type === 'content_block_delta' && ev?.delta?.type === 'text_delta' && ev.delta.text) {
        text += ev.delta.text;
        emit({ t: 'delta', v: ev.delta.text });
      } else if (ev?.type === 'error') {
        throw new ProviderError('claude', 200, JSON.stringify(ev.error).slice(0, 300));
      }
    };

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let at: number;
        while ((at = buf.search(/\r?\n\r?\n/)) !== -1) {
          const block = buf.slice(0, at);
          buf = buf.slice(at).replace(/^\r?\n\r?\n/, '');
          for (const line of block.split(/\r?\n/)) if (line.startsWith('data:')) handle(line.slice(5).trim());
        }
      }
      for (const line of buf.split(/\r?\n/)) if (line.startsWith('data:')) handle(line.slice(5).trim());
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      const timedOut = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
      throw new ProviderError('claude', 0, timedOut ? 'timeout' : String(err));
    }

    return { text: requireText('claude', text, 'no text'), model };
  },
};

// The other providers have no calculator or checking tools, so they are told to take extra care instead
const noTools = (mode: Mode) =>
  mode === 'problem' || mode === 'followup'
    ? '\n\nNote: no calculator or checking tools are available in this reply. Ignore any instruction to use a tool. Work carefully by hand, check every sign and every step, and say so plainly if you are not sure of a result.'
    : '';

// OpenAI: a proper second opinion when Gemini cannot answer. It needs both secrets:
//   supabase secrets set OPENAI_API_KEY=<key> OPENAI_MODEL=<model name>
const openai: Provider = {
  name: 'openai',
  configured: () => !!Deno.env.get('OPENAI_API_KEY') && !!Deno.env.get('OPENAI_MODEL'),
  vision: false,
  call: async (messages, system, mode, _images, hard) => {
    const model = Deno.env.get('OPENAI_MODEL') ?? '';
    const data = await post(
      'openai',
      'https://api.openai.com/v1/chat/completions',
      { Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY') ?? ''}` },
      {
        model,
        max_completion_tokens: hard ? 8192 : 4096,
        messages: [{ role: 'system', content: system + noTools(mode) }, ...messages],
      },
      hard ? 90000 : 45000
    );
    const text = String(data?.choices?.[0]?.message?.content ?? '');
    return {
      text: requireText('openai', text, data?.error ?? data?.choices?.[0]?.finish_reason ?? 'no text'),
      model: data?.model ?? model,
    };
  },
};

const PROVIDERS: Provider[] = [gemini, openai, claude, openrouter];
// Hard questions (complex analysis and similar) go to Claude first, then Gemini, then the rest.
const HARD_PROVIDERS: Provider[] = [claude, gemini, openai, openrouter];

// Topics that are sent to the strongest model automatically, without the browser asking for it
const COMPLEX = /\b(residues?|contour|laurent|cauchy|singularit(y|ies)|analytic|conformal)\b|∮/i;

/* ------------------------------------------------------------------ */
/* Fallback                                                            */
/* ------------------------------------------------------------------ */

async function askWithFallback(
  messages: ChatMessage[],
  system: string,
  mode: Mode,
  images: ImageInput[],
  hard: boolean,
  only?: string,
  emit?: Emit
): Promise<{ text: string; model: string; provider: string }> {
  const chain = (hard ? HARD_PROVIDERS : PROVIDERS).filter(
    (p) => p.configured() && (!only || p.name === only) && (!images.length || p.vision)
  );
  if (!chain.length) throw new ProviderError('none', 0, 'No provider has an API key set');

  // Remember whether text has already reached the student, so a failure part-way through can clear it
  let shown = false;
  const tracked: Emit | undefined = emit
    ? (ev) => {
        if (ev.t === 'delta') shown = true;
        if (ev.t === 'reset') shown = false;
        emit(ev);
      }
    : undefined;

  let lastError: ProviderError | null = null;

  for (const provider of chain) {
    // Gemini sometimes stalls on one request and answers instantly on the next, so everyday
    // questions get one retry after a timeout. Hard questions do not: that would double a long wait.
    const attempts = provider.name === 'gemini' && !hard ? 2 : 1;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (shown) tracked?.({ t: 'reset' });
      const started = Date.now();
      try {
        const result = await provider.call(messages, system, mode, images, hard, tracked);
        console.info('ask timing', JSON.stringify({ provider: provider.name, model: result.model, mode, hard, attempt, ms: Date.now() - started }));
        if (lastError) console.warn(`Answered by ${provider.name} after ${lastError.provider} failed`);
        // Providers that do not stream hand over the whole answer at once
        if (tracked && !shown) tracked({ t: 'delta', v: result.text });
        return { ...result, provider: provider.name };
      } catch (err) {
        lastError = err instanceof ProviderError ? err : new ProviderError(provider.name, 0, String(err));
        console.error(provider.name, lastError.status, lastError.detail, `after ${Date.now() - started} ms`);
        const timedOut = lastError.status === 0 && lastError.detail === 'timeout';
        if (!(timedOut && attempt < attempts)) break; // otherwise retry this provider once
      }
    }
  }

  throw lastError!;
}

/* ------------------------------------------------------------------ */
/* Request handling                                                    */
/* ------------------------------------------------------------------ */

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: ASK_CORS_HEADERS });
}

function readMessages(body: any): ChatMessage[] | null {
  let raw: any[];
  if (typeof body?.message === 'string') raw = [{ role: 'user', content: body.message }];
  else if (Array.isArray(body?.messages)) raw = body.messages;
  else return null;

  const clean: ChatMessage[] = raw
    .slice(-20)
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 120000) }));

  // Keep the most recent messages that fit a total size, so one request cannot carry a huge conversation
  const MAX_TOTAL_CHARS = 150000;
  let used = 0;
  let keepFrom = clean.length;
  for (let k = clean.length - 1; k >= 0; k--) {
    used += clean[k].content.length;
    if (used > MAX_TOTAL_CHARS) break;
    keepFrom = k;
  }
  clean.splice(0, keepFrom);

  // The conversation must start with, and end on, a user message
  while (clean.length && clean[0].role !== 'user') clean.shift();
  if (!clean.length || clean[clean.length - 1].role !== 'user') return null;
  return clean;
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGES = 8; // enough for the pages of a scanned paper
const MAX_TOTAL_IMAGE_CHARS = 9_000_000;
const MAX_IMAGE_CHARS = 4_000_000; // about 3 MB of image once decoded

function readImages(body: any): ImageInput[] | null {
  if (body?.images === undefined) return [];
  if (!Array.isArray(body.images) || body.images.length > MAX_IMAGES) return null;
  const out: ImageInput[] = [];
  let total = 0;
  for (const img of body.images) {
    const ok =
      ALLOWED_IMAGE_TYPES.includes(img?.mimeType) &&
      typeof img?.data === 'string' &&
      img.data.length > 0 &&
      img.data.length <= MAX_IMAGE_CHARS &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(img.data);
    if (!ok) return null;
    total += img.data.length;
    if (total > MAX_TOTAL_IMAGE_CHARS) return null;
    out.push({ mimeType: img.mimeType, data: img.data });
  }
  return out;
}

// Lists the Gemini models this API key can use, so the secrets can be set to names that exist
async function listModels(): Promise<Record<string, unknown>> {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      headers: { 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY') ?? '' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return { models: [], error: `Gemini answered ${res.status}` };
    const data: any = await res.json();
    const models = (data?.models ?? [])
      .filter((m: any) => (m?.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m: any) => String(m.name).replace(/^models\//, ''))
      .filter((n: string) => n.startsWith('gemini-'))
      .sort();
    return { models };
  } catch (err) {
    return { models: [], error: String(err) };
  }
}

function friendlyError(err: unknown): { message: string; status: number; detail: string } {
  if (err instanceof ProviderError) {
    const busy = err.status === 429;
    return {
      message: busy
        ? 'Enginuity is busy right now. Please try again in a minute.'
        : 'Enginuity could not answer just now. Please try again.',
      status: err.status,
      // The real reason, for the browser console. It never reaches the student's screen.
      detail: `${err.provider} ${err.status}: ${err.detail}`.slice(0, 300),
    };
  }
  return { message: 'Something went wrong. Please try again.', status: 500, detail: String(err).slice(0, 300) };
}

// Tries every Gemini model this server would use, with each setting it relies on, and reports what happens.
// This is how to see the real behaviour of your key instead of guessing.
async function selfTest(): Promise<Record<string, unknown>> {
  const headers = { 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY') ?? '' };
  const trial = async (model: string, label: string, extra: Record<string, unknown>, tools = false) => {
    const started = Date.now();
    try {
      const data = await postOnce(
        'gemini',
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        headers,
        {
          contents: [{ role: 'user', parts: [{ text: 'Reply with the single word OK.' }] }],
          ...(tools ? { tools: [CALCULATE_TOOL] } : {}),
          generationConfig: { maxOutputTokens: 256, ...extra },
        },
        25000
      );
      const reply = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text).filter(Boolean).join(' ');
      return { setting: label, ok: true, ms: Date.now() - started, reply: reply.slice(0, 30) };
    } catch (err) {
      const e = err instanceof ProviderError ? err : new ProviderError('gemini', 0, String(err));
      return { setting: label, ok: false, ms: Date.now() - started, status: e.status, why: e.detail.slice(0, 220) };
    }
  };

  const models = geminiModels(true, true);
  const results = await Promise.all(
    models.map(async (model) => ({
      model,
      trials: [
        await trial(model, 'plain', {}),
        await trial(model, 'thinking low', { thinkingConfig: { thinkingLevel: 'low' } }),
        await trial(model, 'thinking medium', { thinkingConfig: { thinkingLevel: 'medium' } }),
        await trial(model, 'calculator tools', {}, true),
      ],
    }))
  );
  return {
    chain_for_hard_questions: models,
    other_providers_configured: {
      openai: openai.configured(),
      claude: claude.configured(),
      openrouter_pinned: openrouter.configured(),
    },
    results,
  };
}

// Each signed-in student gets a daily allowance of AI answers (set DAILY_AI_LIMIT to change it). The program's own exact
// solvers run in the browser and never reach this function, so they stay unlimited. If the counting table has not been
// created yet, the check steps aside and everything keeps working.
const DAILY_LIMIT = Number(Deno.env.get('DAILY_AI_LIMIT') ?? '120');
// The "models" and "selftest" actions cost money and show configuration, so only the emails listed in the
// ADMIN_EMAILS secret (comma separated) may use them. With no list set, they are switched off.
const ADMIN_EMAILS = (Deno.env.get('ADMIN_EMAILS') ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
// QUOTA_FAIL_CLOSED=true makes the daily limit refuse requests when it cannot count, instead of letting them through
const FAIL_CLOSED = Deno.env.get('QUOTA_FAIL_CLOSED') === 'true';

async function adminGate(req: Request): Promise<Response | null> {
  try {
    const url = Deno.env.get('SUPABASE_URL');
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !service || !ADMIN_EMAILS.length) return json({ error: 'Not available.' }, 403);
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data } = await admin.auth.getUser(token);
    const email = data?.user?.email?.toLowerCase();
    if (!email || !ADMIN_EMAILS.includes(email)) return json({ error: 'Not available.' }, 403);
    return null;
  } catch {
    return json({ error: 'Not available.' }, 403);
  }
}

async function quotaGate(req: Request): Promise<Response | null> {
  try {
    const url = Deno.env.get('SUPABASE_URL');
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !service) return null;
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data } = await admin.auth.getUser(token);
    const user = data?.user;
    if (!user) return json({ error: 'Please sign in to ask Enginuity.' }, 401);
    // when the billing engine is on it does the counting (once the mode is known), so the old counter steps aside
    if ((await billingConfig(admin)).engine !== 'off') return null;
    const { data: count, error } = await admin.rpc('bump_ai_usage', { p_user: user.id });
    if (error) {
      console.warn('daily limit skipped:', error.message);
      return FAIL_CLOSED ? json({ error: 'Enginuity could not check your daily allowance. Please try again shortly.' }, 503) : null;
    }
    if (typeof count === 'number' && count > DAILY_LIMIT) {
      return json({ error: 'You have used your ' + DAILY_LIMIT + ' AI answers for today. Questions the program solves exactly (logic, calculus, circuits and more) are still unlimited. The limit resets at midnight UTC.' }, 429);
    }
    return null;
  } catch (err) {
    console.warn('daily limit check failed:', err);
    return FAIL_CLOSED ? json({ error: 'Enginuity could not check your daily allowance. Please try again shortly.' }, 503) : null;
  }
}

/* ------------------------------------------------------------------ */
/* Billing engine: allowances per plan, read from the database          */
/* ------------------------------------------------------------------ */
// The app_config row 'billing_engine' decides what happens:
//   off      the old daily counter is used (or nothing, if its function is missing)
//   observe  every AI call is recorded in the usage ledger, nobody is ever refused
//   enforce  calls are recorded and refused once a plan's allowance is used up
// Prices, allowances and unit weights are all in the database (see the billing engine migration).

interface Lease {
  admin: any;
  userId: string;
  requestId: string;
  started: number;
}

const DEFAULT_WEIGHTS: Record<string, number> = {
  theory: 1, followup: 1, extract: 1, table: 1, problem: 2, diagram: 3, hard: 5, reading: 1, formula: 2,
};
let billingCache: { at: number; engine: string; weights: Record<string, number> } | null = null;

function adminClient(): any {
  const url = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  return url && service ? createClient(url, service, { auth: { persistSession: false } }) : null;
}

// Cached for a minute. If the table is missing or unreachable the engine counts as off, so nothing breaks.
async function billingConfig(admin: any): Promise<{ engine: string; weights: Record<string, number> }> {
  if (billingCache && Date.now() - billingCache.at < 60000) return billingCache;
  try {
    const { data, error } = await admin.from('app_config').select('key,value').in('key', ['billing_engine', 'ai_unit_weights']);
    if (error || !Array.isArray(data)) throw new Error(error?.message ?? 'no config');
    const byKey: Record<string, any> = {};
    for (const row of data) byKey[row.key] = row.value;
    const engine = ['off', 'observe', 'enforce'].includes(byKey.billing_engine) ? byKey.billing_engine : 'off';
    billingCache = { at: Date.now(), engine, weights: { ...DEFAULT_WEIGHTS, ...(byKey.ai_unit_weights ?? {}) } };
  } catch (err) {
    console.warn('billing config unavailable, treating the engine as off:', String(err));
    billingCache = { at: Date.now(), engine: 'off', weights: DEFAULT_WEIGHTS };
  }
  return billingCache;
}

const BILLING_MESSAGES: Record<string, string> = {
  allowance_day: 'You have used your AI allowance for today. Questions the program solves exactly (logic, calculus, circuits and more) are still unlimited. Your allowance resets at midnight.',
  allowance_month: 'You have used your AI allowance for this month. Questions the program solves exactly (logic, calculus, circuits and more) are still unlimited.',
  concurrent: 'Another AI question is still being answered. Wait for it to finish, then ask again.',
};

// Reserves the units for this request. Returns a Response when the student must be refused,
// a lease to settle or release afterwards, or null when the engine is off.
async function billingStart(req: Request, body: any, mode: string, hard: boolean): Promise<Response | Lease | null> {
  const admin = adminClient();
  if (!admin) return null;
  const cfg = await billingConfig(admin);
  if (cfg.engine === 'off') return null;

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data } = await admin.auth.getUser(token);
  const user = data?.user;
  if (!user) return json({ error: 'Please sign in to ask Enginuity.' }, 401);

  const weightKey = hard ? 'hard' : ['theory', 'followup', 'problem', 'extract', 'table', 'diagram'].includes(mode) ? mode : 'reading';
  const units = Math.max(0, Math.round(Number(cfg.weights[weightKey] ?? DEFAULT_WEIGHTS[weightKey] ?? 1)));
  // A client that sends its own request id makes a retry safe: the same id is never charged twice
  const sent = typeof body?.request_id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.request_id) ? body.request_id : null;
  const requestId = sent ?? crypto.randomUUID();

  const { data: res, error } = await admin.rpc('reserve_ai_units', {
    p_user: user.id, p_request: requestId, p_mode: weightKey, p_units: units, p_enforce: cfg.engine === 'enforce',
  });
  if (error || !res) {
    console.warn('allowance check failed:', error?.message);
    return FAIL_CLOSED ? json({ error: 'Enginuity could not check your allowance. Please try again shortly.' }, 503) : null;
  }
  if (res.ok === false) {
    if (res.reason === 'bad_request') return json({ error: 'That request could not be used.' }, 400);
    return json({ error: BILLING_MESSAGES[res.reason] ?? 'Your AI allowance is used up for now.', code: res.reason }, 429);
  }
  return { admin, userId: user.id, requestId, started: Date.now() };
}

async function billingSettle(lease: Lease | null, provider: string, model: string): Promise<void> {
  if (!lease) return;
  try {
    await lease.admin.rpc('settle_ai_units', {
      p_user: lease.userId, p_request: lease.requestId, p_provider: provider, p_model: model, p_ms: Date.now() - lease.started,
      p_tokens_in: usageStore.getStore()?.tin || null, p_tokens_out: usageStore.getStore()?.tout || null,
    });
  } catch (err) {
    console.warn('settle failed:', String(err));
  }
}

async function billingRelease(lease: Lease | null): Promise<void> {
  if (!lease) return;
  try {
    await lease.admin.rpc('release_ai_units', { p_user: lease.userId, p_request: lease.requestId });
  } catch (err) {
    console.warn('release failed:', String(err));
  }
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: ASK_CORS_HEADERS });
  usageStore.enterWith({ tin: 0, tout: 0 });

  try {
    const body = await req.json();
    if (body?.action === 'models' || body?.action === 'selftest') {
      const denied = await adminGate(req);
      if (denied) return denied;
      return json(body.action === 'models' ? await listModels() : await selfTest());
    }
    const blocked = await quotaGate(req);
    if (blocked) return blocked;

    const messages = readMessages(body);
    if (!messages) return json({ error: 'Send a message to ask.' }, 400);

    const images = readImages(body);
    if (!images) return json({ error: 'That file could not be used. Try a smaller image or fewer pages.' }, 400);

    const mode: Mode =
      body?.mode === 'theory' ? 'theory'
      : body?.mode === 'extract' ? 'extract'
      : body?.mode === 'followup' ? 'followup'
      : body?.mode === 'netlist' ? 'netlist'
      : body?.mode === 'theorem' ? 'theorem'
      : body?.mode === 'ac' ? 'ac'
      : body?.mode === 'transient' ? 'transient'
      : body?.mode === 'table' ? 'table'
      : body?.mode === 'diagram' ? 'diagram'
      : 'problem';
    const system =
      mode === 'theory' ? SYSTEM_THEORY
      : mode === 'extract' ? SYSTEM_EXTRACT
      : mode === 'followup' ? SYSTEM_FOLLOWUP
      : mode === 'netlist' ? SYSTEM_NETLIST
      : mode === 'theorem' ? SYSTEM_THEOREM
      : mode === 'ac' ? SYSTEM_AC
      : mode === 'transient' ? SYSTEM_TRANSIENT
      : mode === 'table' ? SYSTEM_TABLE
      : mode === 'diagram' ? SYSTEM_DIAGRAM
      : SYSTEM_PROBLEM;

    // Hard mode only applies to solving problems, never to extraction, theory or reading a circuit.
    // The browser's own decision (hard: true or false) wins. Only when it sends nothing does the
    // server guess from the wording.
    const lastUser = messages[messages.length - 1].content;
    const wantsHard = typeof body?.hard === 'boolean' ? body.hard : COMPLEX.test(lastUser);
    const hard = wantsHard && (mode === 'problem' || mode === 'followup');

    // Browsers may only pin the free providers. Claude is never selectable from outside.
    const only = body?.provider === 'gemini' || body?.provider === 'openrouter' ? body.provider : undefined;

    // Allowances: reserve the units for this request (does nothing while the engine is off)
    const lease = await billingStart(req, body, mode, hard);
    if (lease instanceof Response) return lease;

    // Streaming: the answer is sent as it is written, as server-sent events
    if (body?.stream === true && mode !== 'extract' && mode !== 'netlist' && mode !== 'theorem' && mode !== 'ac' && mode !== 'transient' && mode !== 'table' && mode !== 'diagram') {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const send = (obj: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
          // A quiet line every few seconds keeps the connection open while the model is thinking or checking
          const beat = setInterval(() => controller.enqueue(encoder.encode(': ping\n\n')), 8000);
          try {
            const { text, model, provider } = await askWithFallback(messages, system, mode, images, hard, only, send as Emit);
            await billingSettle(lease, provider, model);
            send({ t: 'done', model, provider, text });
          } catch (err) {
            await billingRelease(lease);
            console.error('ask stream failed', err);
            const f = friendlyError(err);
            send({ t: 'error', v: f.message });
          } finally {
            clearInterval(beat);
            controller.close();
          }
        },
      });
      return new Response(stream, {
        headers: {
          ...ASK_CORS_HEADERS,
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    let result: Awaited<ReturnType<typeof askWithFallback>>;
    try {
      result = await askWithFallback(messages, system, mode, images, hard, only);
    } catch (err) {
      await billingRelease(lease);
      throw err;
    }
    const { text, model, provider } = result;
    await billingSettle(lease, provider, model);
    return json({ answer: text, model, provider });
  } catch (err) {
    if (err instanceof ProviderError) {
      // Full detail is in the function logs; the student gets a normal sentence
      const { message, status, detail } = friendlyError(err);
      return json({ error: message, status }, 502);
    }
    console.error('ask failed', err);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});