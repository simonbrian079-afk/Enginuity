// A half answer marked "solved exactly" is worse than none. If the question asks for something the
// formula engine did not work out, the engine stands aside and the question carries on to the next solver.
const ALWAYS = /instantaneous|\b(?:equation|expression|waveform|phasor diagram|sketch|draw|plot)\b|\b(?:in|through|across) each\b|disconnected|then connected|sideband amplitudes?/i;
const NEEDS: [asked: RegExp, answered: RegExp][] = [
  [/voltage (?:drop )?across|voltage (?:after|at t)/i, /\b(?:Vout|Vr|Vdc)\b/],
  [/\bafter \d/i, /\bafter\b/],
  [/reactive power/i, /\bQ[c ]? =/],
  [/apparent power/i, /\bS =/],
  [/output power|zener power|power (?:rating|in the zener)/i, /\bPout\b/],
  [/power (?:dissipated|consumed)|(?:real|active) power/i, /\bP\w* =/],
];

export function asksMore(question: string, answer: string): boolean {
  // given data ("output power 9 kW") comes before the request; only the request is checked for extra quantities
  const request = /\b(?:find|calculate|determine|compute|obtain|what)\b[\s\S]*/i.exec(question)?.[0] ?? question;
  return ALWAYS.test(question) || NEEDS.some(([asked, answered]) => asked.test(request) && !answered.test(answer));
}

/* Quantities the older engines are known to leave out */
const OLDER: [asked: RegExp, answered: RegExp][] = [
  [/\b(?:step|impulse|ramp) response\b/i, /y\(t\)/],
  [/\bzeros?\b(?![\s-](?:state|input|order))/i, /\bzeros?\b/i],
  [/rise time/i, /\btr =/],
  [/input impedance/i, /\bZin\b/],
  [/velocity (?:after|at) /i, /\bafter\b/],
  [/surface resistance/i, /\bRs\b/],
  [/\band (?:the )?power\b/i, /\bP\w* =/],
];
export function leavesOut(question: string, answer: string): boolean {
  const request = /\b(?:find|calculate|determine|compute|obtain|what)\b[\s\S]*/i.exec(question)?.[0] ?? question;
  return OLDER.some(([asked, answered]) => asked.test(request) && !answered.test(answer));
}
