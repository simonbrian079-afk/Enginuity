// deno-lint-ignore-file no-explicit-any
// supabase/functions/billing/index.ts
//
// What a signed-in student can ask the billing engine. Every action needs a valid sign-in.
//   { action: "entitlements" }                      the plan, the limits and what is left of today's allowance
//   { action: "checkout", plan: "student_semester" } starts a Paystack payment and returns the page to pay on
//   { action: "status", reference: "enx_..." }       the state of one of the student's own payments
//
// The price is never taken from the browser: the plan code goes in, and the database decides the amount.
// Checkout stays off until app_config.checkout_enabled is true.
//
// Secrets: PAYSTACK_SECRET_KEY, SITE_URL (where Paystack sends the student back, e.g. https://your-site.com).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: CORS });

const MAX_OPEN_CHECKOUTS_PER_HOUR = 5;

export interface BillingDeps {
  admin: any;
  secret: string | undefined;
  siteUrl: string | undefined;
  fetchFn: typeof fetch;
}

export async function handleBilling(req: Request, deps: BillingDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  if (!deps.admin) return reply(500, { error: 'Not configured' });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'Bad request' });
  }

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await deps.admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return reply(401, { error: 'Please sign in.' });

  if (body?.action === 'entitlements') {
    const { data, error } = await deps.admin.rpc('get_entitlements', { p_user: user.id });
    if (error) return reply(500, { error: 'Could not read your plan.' });
    return reply(200, { entitlements: data });
  }

  if (body?.action === 'status') {
    const ref = typeof body.reference === 'string' ? body.reference : '';
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(ref)) return reply(400, { error: 'Bad reference' });
    const { data } = await deps.admin
      .from('payment_transactions').select('status,plan_code,paid_at').eq('provider_ref', ref).eq('user_id', user.id).maybeSingle();
    if (!data) return reply(404, { error: 'No such payment.' });
    return reply(200, { status: data.status, plan: data.plan_code, paid_at: data.paid_at });
  }

  if (body?.action === 'checkout') {
    const { data: cfg } = await deps.admin.from('app_config').select('value').eq('key', 'checkout_enabled').maybeSingle();
    if (cfg?.value !== true) return reply(503, { error: 'Payments are not open yet.' });
    if (!deps.secret || !deps.siteUrl) return reply(503, { error: 'Payments are not available right now.' });

    const plan = typeof body.plan === 'string' ? body.plan : '';
    if (!/^[a-z0-9_]{3,40}$/.test(plan)) return reply(400, { error: 'Choose a plan.' });

    // a student cannot open checkouts without limit
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await deps.admin
      .from('payment_transactions').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since);
    if ((count ?? 0) >= MAX_OPEN_CHECKOUTS_PER_HOUR) return reply(429, { error: 'Too many payment attempts. Please wait a little and try again.' });

    const reference = 'enx_' + crypto.randomUUID().replace(/-/g, '');
    const { data: started, error } = await deps.admin.rpc('start_payment', { p_user: user.id, p_plan: plan, p_ref: reference });
    if (error || !started) return reply(500, { error: 'Could not start the payment.' });
    if (started.ok === false) {
      return reply(started.reason === 'unknown_plan' ? 400 : 500, { error: started.reason === 'unknown_plan' ? 'That plan is not for sale.' : 'Could not start the payment.' });
    }

    let init: any = null;
    try {
      const res = await deps.fetchFn('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${deps.secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: user.email,
          amount: Math.round(Number(started.amount_kes) * 100), // smallest currency unit
          currency: 'KES',
          reference,
          callback_url: `${deps.siteUrl.replace(/\/$/, '')}/?payment=${reference}`,
          channels: ['mobile_money', 'card'],
          metadata: { plan, user_id: user.id },
        }),
      });
      if (res.ok) init = (await res.json())?.data;
    } catch (err) {
      console.error('initialize error:', String(err));
    }
    if (!init?.authorization_url) {
      await deps.admin.from('payment_transactions').update({ status: 'failed', failure_reason: 'initialize_failed' }).eq('provider_ref', reference);
      return reply(502, { error: 'The payment page could not be opened. Please try again.' });
    }
    return reply(200, { url: init.authorization_url, reference });
  }

  return reply(400, { error: 'Unknown action' });
}

Deno.serve((req) => {
  const url = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const admin = url && service ? createClient(url, service, { auth: { persistSession: false } }) : null;
  return handleBilling(req, {
    admin,
    secret: Deno.env.get('PAYSTACK_SECRET_KEY'),
    siteUrl: Deno.env.get('SITE_URL'),
    fetchFn: fetch,
  });
});