// Decides whether a question asks for an explanation (theory) or a calculation (problem).
// A wrong guess is costly: theory mode tells the model not to calculate, so numbers in the question matter.

const PROOF = /\b(?:prove|verify|demonstrate)\s+that\b|\bprove\b|\bderive\b/i;

const THEORY_START =
  /^\s*(?:briefly|concisely|clearly|in\s+brief|please)?[\s,]*(what|why|how|when|which|who|define|explain|describe|state|derive|prove|discuss|outline|distinguish|compare|list|name|give|show that|write short notes|tell me about|overview of|introduction to|is|are|does|do|can|could|would|should)\b/i;

// A number with an engineering unit, a list of values, or an operation on an expression: these are calculations
const QUANTITY = /\b\d+(?:\.\d+)?\s*(?:[kKMGmµμunp]?(?:Ω|ohms?|V|A|W|Hz|F|H|J|N|Pa|K|s|m|g|C|T|VA|var)|°\s*C|%|rad|degrees?)(?![A-Za-z])/;
const DATA_LIST = /\d\s*(?:,|;)\s*-?\d+\s*(?:,|;)\s*-?\d/;
const OPERATION_ON_EXPRESSION = /\b(?:transform|derivative|integral|antiderivative|limit|series|residue|inverse)\s+of\s+[^.?]*(?:[()^]|\d|\b[tsxz]\b)/i;
const ASKS_TO_COMPUTE = /\b(?:find|calculate|compute|determine|evaluate|solve|simplify|differentiate|integrate)\b/i;

export const isProof = (query: string): boolean => PROOF.test(query);

export function looksLikeTheory(query: string): boolean {
  if (PROOF.test(query)) return true;
  if (query.includes('=')) return false;
  if (QUANTITY.test(query) || DATA_LIST.test(query) || OPERATION_ON_EXPRESSION.test(query)) return false;
  if (/\d/.test(query) && ASKS_TO_COMPUTE.test(query)) return false;
  return THEORY_START.test(query);
}
