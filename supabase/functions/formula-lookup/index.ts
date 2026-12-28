// supabase/functions/formula-lookup/index.ts
//
// Looks a formula/law/theorem up with Gemini and returns structured JSON that
// FormulaEngine.tsx renders directly.
//
// It first tries with Google Search so the answer comes from real sources.
// If Google refuses search for this key (a quota error on free keys), it
// retries without search and marks the answer "grounded: false" so the app
// can label it as not checked online.
//
// Setup:
//   supabase secrets set GEMINI_API_KEY=your-key
//   supabase functions deploy formula-lookup
//
// Optional: supabase secrets set GEMINI_MODEL=<model name> to change the model.
// Google is retiring the gemini-2.5 models, so don't point this at them.

import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.1-flash-lite';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

function systemPrompt(grounded: boolean): string {
  const intro = grounded
    ? 'Use Google Search to find the exact, standard form of the requested law, theorem or formula from authoritative sources (university course notes, MIT OCW, LibreTexts, HyperPhysics, NIST, IEEE, standard textbooks).'
    : 'You cannot search the web right now. Give the exact, standard textbook form of the requested law, theorem or formula from what you know.';

  const sourceRule = grounded
    ? '- Take the formula from the sources. Do not reconstruct it from memory. If reliable sources disagree or you cannot find it, return {"found": false}.'
    : '- Only answer if you are completely sure of the standard form. If you have any doubt, return {"found": false}. Never guess.';

  return `You are a reference librarian for university electrical and electronics engineering students.

${intro}

Rules:
${sourceRule}
- All math is LaTeX without $ delimiters in formula fields. In "definition" and "applications" use plain text. Inside "example" strings, wrap inline math in $...$.
- You are writing JSON, so every LaTeX backslash must be doubled: write \\\\frac, \\\\nabla, \\\\text, \\\\oint.
- Write every fraction as \\\\frac{numerator}{denominator}, never with a slash, and every power with braces, like x^{2}. Never use plain-text math such as a/b or x^2.
- Every symbol that appears in a formula must be listed in "variables" with its SI unit.
- Give integral and differential forms where they exist. Put extra standard forms in "other_forms".
- The worked example must use real numbers and the arithmetic must be correct. Write steps as: applying the law, substituting, solving.
- Respond with a single JSON object and nothing else. No markdown fences.

Shape:
{
  "found": true,
  "entity": {
    "title": string,
    "type": "Law" | "Theorem" | "Formula" | "Identity" | "Definition",
    "discipline": "Calculus" | "Electromagnetics" | "Physics" | "Circuits" | "Thermodynamics" | "Other",
    "definition": string,
    "formula_expression": string,
    "differential_form": string,
    "other_forms": [{ "label": string, "expression": string }],
    "variables": [{ "symbol": string, "definition": string, "unit": string }],
    "applications": string,
    "example": { "given": string, "find": string, "steps": [string], "result": string }
  }
}`;
}

function extractJson(text: string): any | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function buildGeminiRequestBody(topic: string, discipline: string | undefined, grounded: boolean): Record<string, unknown> {
  const prompt = `Topic: ${topic.trim()}${discipline ? `\nDiscipline: ${discipline}` : ''}`;

  return {
    systemInstruction: { parts: [{ text: systemPrompt(grounded) }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    ...(grounded ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: { temperature: 0.1, maxOutputTokens: 3000 },
  };
}

function callGemini(topic: string, discipline: string | undefined, grounded: boolean): Promise<Response> {
  const apiKey = Deno.env.get('GEMINI_API_KEY') ?? '';

  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(buildGeminiRequestBody(topic, discipline, grounded)),
  });
}

// Only signed-in students may use the paid lookup. The public anon key alone is not enough.
async function signedIn(req: Request): Promise<boolean> {
  try {
    const url = Deno.env.get('SUPABASE_URL'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!url || !service || !token) return false;
    const { data } = await createClient(url, service, { auth: { persistSession: false } }).auth.getUser(token);
    return Boolean(data?.user);
  } catch {
    return false;
  }
}

// Every lookup uses Google Search grounding, which is billed per request, so it needs a signed-in student and a
// daily limit (FORMULA_DAILY_LIMIT, default 40). QUOTA_FAIL_CLOSED=true refuses lookups when the count cannot be
// made, instead of letting them through.
const FORMULA_LIMIT = Number(Deno.env.get('FORMULA_DAILY_LIMIT') ?? '40');
const FAIL_CLOSED = Deno.env.get('QUOTA_FAIL_CLOSED') === 'true';

async function formulaGate(req: Request): Promise<Response | null> {
  const deny = (error: string, status: number) => new Response(JSON.stringify({ found: false, error }), { status, headers: CORS });
  const unavailable = () => (FAIL_CLOSED ? deny('Formula lookup could not check your daily allowance. Please try again shortly.', 503) : null);
  try {
    const url = Deno.env.get('SUPABASE_URL');
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !service) return unavailable();
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data } = await admin.auth.getUser(token);
    const user = data?.user;
    if (!user) return deny('Please sign in to look up formulas.', 401);
    const { data: count, error } = await admin.rpc('bump_ai_usage', { p_user: user.id, p_scope: 'formula' });
    if (error) {
      console.warn('formula limit skipped:', error.message);
      return unavailable();
    }
    if (typeof count === 'number' && count > FORMULA_LIMIT) {
      return deny('You have used your ' + FORMULA_LIMIT + ' formula lookups for today. The limit resets at midnight UTC.', 429);
    }
    return null;
  } catch (err) {
    console.warn('formula limit check failed:', err);
    return unavailable();
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (!(await signedIn(req))) return new Response(JSON.stringify({ found: false, error: 'Please sign in to search.' }), { status: 401, headers: CORS });

  try {
    const { topic, discipline } = await req.json();
    if (typeof topic !== 'string' || !topic.trim() || topic.length > 200) {
      return new Response(JSON.stringify({ found: false, error: 'Invalid topic' }), { status: 400, headers: CORS });
    }

    const blocked = await formulaGate(req);
    if (blocked) return blocked;

    // 1) with Google Search; 2) if Google refuses search for this key, without it
    let grounded = true;
    let res = await callGemini(topic, discipline, true);
    if ([400, 403, 429].includes(res.status)) {
      console.warn('Search call refused', res.status, (await res.text()).slice(0, 300));
      grounded = false;
      res = await callGemini(topic, discipline, false);
    }

    if (!res.ok) {
      const detail = await res.text();
      console.error('Gemini error', res.status, detail);
      return new Response(
        JSON.stringify({ found: false, error: 'Upstream error', status: res.status }),
        { status: 502, headers: CORS }
      );
    }

    const data = await res.json();
    const candidate = data?.candidates?.[0];

    const text = (candidate?.content?.parts ?? [])
      .map((p: any) => p?.text)
      .filter(Boolean)
      .join('\n');

    // Pages Google Search actually used, so the UI can link to them
    const seen = new Set<string>();
    const sources: { title: string; url: string }[] = [];
    for (const chunk of candidate?.groundingMetadata?.groundingChunks ?? []) {
      const url = chunk?.web?.uri;
      if (url && !seen.has(url)) {
        seen.add(url);
        sources.push({ title: chunk.web.title ?? '', url });
      }
    }

    const parsed = extractJson(text);
    if (!parsed?.found || !parsed?.entity) {
      return new Response(JSON.stringify({ found: false }), { headers: CORS });
    }

    return new Response(
      JSON.stringify({
        found: true,
        entity: parsed.entity,
        sources: sources.slice(0, 5),
        // only "grounded" if search ran and actually returned pages
        grounded: grounded && sources.length > 0,
      }),
      { headers: CORS }
    );
  } catch (err) {
    console.error('formula-lookup failed', err);
    return new Response(JSON.stringify({ found: false, error: 'Lookup failed' }), { status: 500, headers: CORS });
  }
});