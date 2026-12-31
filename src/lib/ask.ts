// src/lib/ask.ts
import { supabase } from './supabase';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

// "theory" gets the explanation prompt and more thinking time, "extract" finds the questions
// in a file or picture, "followup" continues a conversation about a solution, "netlist" reads a
// circuit into a list of parts and nodes, "theorem" reads a Thevenin / Norton / maximum power /
// superposition / delta-wye question into JSON, and "problem" (the default) solves with the calculator.
export type AskMode = 'problem' | 'theory' | 'extract' | 'followup' | 'netlist' | 'theorem' | 'table' | 'diagram';

export type ImageInput = { mimeType: string; data: string }; // data is base64 without the data: prefix

export type AskOptions = { mode?: AskMode; images?: ImageInput[]; hard?: boolean; requestId?: string };

function requestBody(input: string | ChatMessage[], options: AskOptions) {
  return {
    ...(typeof input === 'string' ? { message: input } : { messages: input }),
    request_id: options.requestId ?? crypto.randomUUID(),
    ...(options.mode ? { mode: options.mode } : {}),
    ...(options.images?.length ? { images: options.images } : {}),
    // Sent when it is explicitly true OR false. Leaving it out makes the server guess from the
    // whole message, and a paper's heading ("Complex Analysis") would make every question hard.
    ...(typeof options.hard === 'boolean' ? { hard: options.hard } : {}),
  };
}

/**
 * Sends a question (or a whole conversation) to the backend and returns the answer.
 * The browser only talks to Supabase. The AI keys never leave the server.
 *
 * hard: true asks for the strongest model and the longest thinking time. Use it for
 * complex analysis and other questions where a quick answer is likely to be wrong.
 * hard: false keeps a question on the fast path. Leave it out to let the server decide.
 */
export async function askEnginuity(input: string | ChatMessage[], options: AskOptions = {}): Promise<string> {
  const { data, error } = await supabase.functions.invoke('ask', { body: requestBody(input, options) });

  if (error) {
    let message = 'Something went wrong. Please try again.';
    const res = (error as any)?.context;
    if (res && typeof res.json === 'function') {
      try {
        const j = await res.json();
        if (j?.error) message = j.error;
        if (j?.detail) console.error('Enginuity error detail:', j.detail);
      } catch {
        /* keep the default message */
      }
    }
    throw new Error(message);
  }

  // Which provider answered (visible in the browser console, handy while testing)
  if (data?.provider) console.info('Enginuity answered with', data.provider, data.model);

  return data?.answer ?? '';
}

export interface StreamHandlers {
  /** Called with everything written so far, each time more arrives. */
  onText?: (full: string) => void;
  /** Called with short notes such as "Checking the working…". */
  onStatus?: (note: string) => void;
}

/**
 * Like askEnginuity, but the answer arrives as it is written. Resolves with the full answer.
 * If streaming is not possible (no connection details, or the network blocks it), it quietly
 * falls back to the ordinary request, so a student always gets an answer.
 */
export async function askEnginuityStream(
  input: string | ChatMessage[],
  options: AskOptions = {},
  handlers: StreamHandlers = {}
): Promise<string> {
  // the same id is used for the stream and for the fallback below, so one question is only ever charged once
  options = { ...options, requestId: options.requestId ?? crypto.randomUUID() };
  const env = ((import.meta as any).env ?? {}) as Record<string, string | undefined>;
  const base: string | undefined = (supabase as any)?.supabaseUrl ?? env.VITE_SUPABASE_URL;
  const key: string | undefined = (supabase as any)?.supabaseKey ?? env.VITE_SUPABASE_ANON_KEY;
  if (!base || !key || typeof fetch !== 'function') return askEnginuity(input, options);

  // The server counts AI answers per signed-in student, so the request carries their sign-in
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token ?? key;

  let res: Response;
  try {
    res = await fetch(`${base}/functions/v1/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: key },
      body: JSON.stringify({ ...requestBody(input, options), stream: true }),
    });
  } catch {
    return askEnginuity(input, options);
  }

  if (!res.ok) {
    let message = 'Something went wrong. Please try again.';
    try {
      const j = await res.json();
      if (j?.error) message = j.error;
      if (j?.detail) console.error('Enginuity error detail:', j.detail);
    } catch {
      /* keep the default message */
    }
    throw new Error(message);
  }

  // Something between the browser and the function answered with a plain reply instead of a stream
  if (!res.body || !/text\/event-stream/i.test(res.headers.get('content-type') ?? '')) {
    const j = await res.json().catch(() => null);
    return j?.answer ?? (await askEnginuity(input, options));
  }

  let full = '';
  let final: string | null = null;
  let failure: string | null = null;

  const handle = (raw: string) => {
    let ev: any;
    try {
      ev = JSON.parse(raw);
    } catch {
      return;
    }
    if (ev.t === 'delta' && typeof ev.v === 'string') {
      full += ev.v;
      handlers.onText?.(full);
    } else if (ev.t === 'reset') {
      full = '';
      handlers.onText?.('');
    } else if (ev.t === 'status' && typeof ev.v === 'string') {
      handlers.onStatus?.(ev.v);
    } else if (ev.t === 'done') {
      final = typeof ev.text === 'string' && ev.text ? ev.text : full;
      if (ev.provider) console.info('Enginuity answered with', ev.provider, ev.model);
    } else if (ev.t === 'error') {
      failure = typeof ev.v === 'string' ? ev.v : 'Something went wrong. Please try again.';
      if (ev.detail) console.error('Enginuity error detail:', ev.detail);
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
  } catch {
    /* connection dropped: use whatever arrived, or fall back below */
  }

  if (failure) throw new Error(failure);
  if (final !== null) return final;
  if (full.trim()) return full;
  return askEnginuity(input, options);
}