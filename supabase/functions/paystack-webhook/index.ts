// deno-lint-ignore-file no-explicit-any
// supabase/functions/paystack-webhook/index.ts
//
// Paystack calls this when a payment succeeds. Nothing here trusts the request:
//   1. The signature is checked (HMAC-SHA512 of the raw body with the secret key).
//   2. The event is recorded once, so a repeat of the same event does nothing.
//   3. The payment is verified with Paystack's own API before anything is activated.
//   4. The amount and currency must match the price stored for the plan, inside the database.
// Only then does complete_payment() activate the plan, and it does so exactly once.
//
// Secrets: PAYSTACK_SECRET_KEY (a test key while testing). Deploy with verify_jwt = false, because Paystack
// does not send a Supabase token. The signature is the authentication.
import { createClient } from 'npm:@supabase/supabase-js@2';

const PROVIDER = 'paystack';
const encoder = new TextEncoder();

async function hmacSha512Hex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(body)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// compares without stopping at the first different character
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export interface WebhookDeps {
  secret: string | undefined;
  admin: any;
  fetchFn: typeof fetch;
}

export async function handleWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  if (!deps.secret || !deps.admin) return reply(500, { error: 'Not configured' });

  const raw = await req.text();
  const sent = (req.headers.get('x-paystack-signature') ?? '').toLowerCase();
  const expected = await hmacSha512Hex(deps.secret, raw);
  if (!sent || !safeEqual(sent, expected)) return reply(401, { error: 'Bad signature' });

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return reply(400, { error: 'Bad body' });
  }
  if (event?.event !== 'charge.success') return reply(200, { ok: true, ignored: event?.event ?? 'unknown' });

  const data = event.data ?? {};
  const ref = typeof data.reference === 'string' ? data.reference : '';
  if (!ref) return reply(200, { ok: true, ignored: 'no reference' });
  const key = `charge.success:${data.id ?? ref}`;

  const { data: rec, error: recErr } = await deps.admin.rpc('record_webhook', { p_provider: PROVIDER, p_key: key });
  if (recErr || !rec) {
    console.error('record_webhook failed:', recErr?.message);
    return reply(500, { error: 'Could not record the event' }); // Paystack will try again
  }
  if (rec.process === false) return reply(200, { ok: true, duplicate: true });

  const finish = async (result: string) => {
    await deps.admin.rpc('finish_webhook', { p_provider: PROVIDER, p_key: key, p_result: result });
  };

  // Ask Paystack directly. The body of the webhook alone is never enough.
  let verified: any;
  try {
    const res = await deps.fetchFn(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, {
      headers: { Authorization: `Bearer ${deps.secret}` },
    });
    if (!res.ok) {
      console.error('verify call failed:', res.status);
      return reply(502, { error: 'Could not verify' }); // not finished, so a retry will process it
    }
    verified = (await res.json())?.data;
  } catch (err) {
    console.error('verify call error:', String(err));
    return reply(502, { error: 'Could not verify' });
  }

  if (!verified || verified.status !== 'success' || verified.reference !== ref) {
    await finish('verify_not_success');
    return reply(200, { ok: true, result: 'verify_not_success' });
  }

  const amountKes = Number(verified.amount) / 100; // Paystack amounts are in the smallest unit
  const { data: done, error: doneErr } = await deps.admin.rpc('complete_payment', {
    p_provider: PROVIDER,
    p_ref: ref,
    p_amount_kes: amountKes,
    p_currency: String(verified.currency ?? ''),
    p_paid_at: verified.paid_at ?? null,
    p_fee_kes: verified.fees != null ? Number(verified.fees) / 100 : null,
    // only what is needed for reconciliation: no customer details, no card data
    p_raw: { id: verified.id, status: verified.status, channel: verified.channel, amount: verified.amount, currency: verified.currency, paid_at: verified.paid_at },
  });
  if (doneErr || !done) {
    console.error('complete_payment failed:', doneErr?.message);
    return reply(500, { error: 'Could not complete' }); // not finished, so a retry will process it
  }

  await finish(done.reason ?? (done.ok ? 'ok' : 'rejected'));
  if (done.ok === false) console.warn('payment rejected:', ref, done.reason);
  return reply(200, { ok: true, result: done.reason });
}

Deno.serve((req) => {
  const url = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const admin = url && service ? createClient(url, service, { auth: { persistSession: false } }) : null;
  return handleWebhook(req, { secret: Deno.env.get('PAYSTACK_SECRET_KEY'), admin, fetchFn: fetch });
});