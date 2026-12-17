declare const Deno: {
  env: {
    get(name: string): string | undefined;
  };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  // Retired: the app uses the "ask" function, which checks who is asking. This one had no sign-in check.
  return new Response(JSON.stringify({ error: "This endpoint has been retired." }), { status: 410, headers: corsHeaders });

  try {
    const { query } = await req.json();

    if (!query || typeof query !== "string") {
      return new Response(
        JSON.stringify({ error: "Missing or invalid 'query' in request body" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      console.error("GEMINI_API_KEY not set in Supabase secrets");
      return new Response(
        JSON.stringify({ error: "Server misconfigured — missing API key" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const prompt = `You are Enginuity, an engineering reasoning assistant for Electrical and Electronics Engineering students.

Answer the following question with clear, concise, step-by-step reasoning and a final answer.

Formatting rules — follow these exactly:
- Do NOT restate or copy out the question text. Go straight into solving it.
- If the input contains multiple distinct questions or parts (e.g. "Question 1", "Question 2", "Part I", "Part II"), answer each one separately under a short heading like "Question 1:" — do not merge them into one wall of text.
- Use real Unicode math symbols directly as plain characters: √ (not "sqrt"), Ω (not "ohm"), π, τ, ±, ×, ÷, ², ³, ≤, ≥, ≈. Do NOT spell these out in words, and do NOT use LaTeX or $$ delimiters — just type the actual symbol character.
- No Markdown: no **bold**, no # headers, no bullet dashes, no backticks, no pipe tables.
- Keep it concise and scannable, like a clean written solution — not a lecture. Short lines. A blank line between logical steps. No filler sentences repeating what was just said.
- Where it fits the problem, structure steps as: "Given: ...", "Applying: ...", "Substituting: ...", "Therefore: ..." — but don't force this pattern onto questions that don't need it (e.g. short conceptual answers, tables of results).
- End with a clear final answer or summary.

Question:
${query}`;

    const requestBody = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    });

    const geminiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";
    const maxAttempts = 3;
    let geminiRes: Response | null = null;
    let lastErrText = "";

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const res = await fetch(geminiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: requestBody,
      });

      if (res.ok) {
        geminiRes = res;
        break;
      }

      // Only retry on transient errors — overloaded (503) or rate-limited (429).
      // Anything else (bad request, auth failure, etc.) fails immediately.
      if (res.status !== 503 && res.status !== 429) {
        geminiRes = res;
        break;
      }

      lastErrText = await res.text();
      console.warn(`Gemini attempt ${attempt} failed with ${res.status}, retrying...`);

      if (attempt < maxAttempts) {
        const delayMs = attempt * 1000; // 1s, then 2s
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      } else {
        geminiRes = res;
      }
    }

    if (!geminiRes || !geminiRes.ok) {
      const errText = geminiRes ? await geminiRes.text().catch(() => lastErrText) : lastErrText;
      console.error("Gemini API error after retries:", geminiRes?.status, errText);
      return new Response(
        JSON.stringify({ error: "AI provider request failed", detail: errText }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await geminiRes.json();
    const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "No answer returned.";

    return new Response(
      JSON.stringify({ answer }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("ask-ai function error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});