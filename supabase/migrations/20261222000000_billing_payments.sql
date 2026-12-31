-- Billing engine, part 2: payments, webhook idempotency, refunds, subscription expiry and cost estimates.
-- Run after 20261221000000_billing_engine.sql. Safe to run again.
--
-- Rules this file enforces:
--   * The price of a payment is read from the plans table inside the database. The browser never sends an amount.
--   * A plan is only activated by complete_payment(), which the webhook calls AFTER it has checked the signature and
--     verified the transaction with the payment provider. A success message in the browser grants nothing.
--   * complete_payment() is idempotent: the same payment can arrive any number of times and activates once.
--   * Only the service role can call any of these functions.

insert into public.app_config (key, value, note) values
  ('checkout_enabled', 'false'::jsonb, 'set to true only after Paystack keys are configured and tested'),
  ('usd_kes_rate',     'null'::jsonb,  'KES per 1 USD. Set it before cost estimates can be calculated')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- tables
create table if not exists public.payment_transactions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references auth.users(id) on delete set null,   -- financial records outlive the account
  plan_code       text not null references public.plans(code),
  provider        text not null default 'paystack',
  provider_ref    text not null,
  amount_kes      numeric(12,2) not null check (amount_kes > 0),
  currency        text not null default 'KES',
  status          text not null default 'initiated' check (status in ('initiated','success','failed','refunded')),
  failure_reason  text,
  fee_kes         numeric(12,2),
  paid_at         timestamptz,
  subscription_id uuid references public.subscriptions(id),
  raw             jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (provider, provider_ref)
);
create index if not exists idx_payment_tx_user on public.payment_transactions (user_id, created_at desc);
alter table public.payment_transactions enable row level security;
revoke all on table public.payment_transactions from anon, authenticated;
grant select on table public.payment_transactions to authenticated;
drop policy if exists payment_tx_read_own on public.payment_transactions;
create policy payment_tx_read_own on public.payment_transactions for select to authenticated using (auth.uid() = user_id);

create table if not exists public.webhook_events (
  id           bigint generated always as identity primary key,
  provider     text not null,
  event_key    text not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  result       text,
  unique (provider, event_key)
);
alter table public.webhook_events enable row level security;
revoke all on table public.webhook_events from anon, authenticated;

create table if not exists public.billing_audit_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  actor  text not null,
  action text not null,
  detail jsonb
);
alter table public.billing_audit_log enable row level security;
revoke all on table public.billing_audit_log from anon, authenticated;

-- ---------------------------------------------------------------- entitlements: a subscription counts only once it has started
create or replace function public.get_entitlements(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as
$$
declare
  v_tz        text := coalesce(public.billing_cfg('quota_timezone') #>> '{}', 'UTC');
  v_grace     integer := coalesce((public.billing_cfg('past_due_grace_days') #>> '{}')::integer, 5);
  v_role      text;
  v_plan      text;
  v_limits    jsonb;
  v_day_from  timestamptz := date_trunc('day',   now() at time zone v_tz) at time zone v_tz;
  v_mon_from  timestamptz := date_trunc('month', now() at time zone v_tz) at time zone v_tz;
  v_used_day  integer;
  v_used_mon  integer;
  v_lim_day   integer;
  v_lim_mon   integer;
begin
  select role into v_role from public.profiles where user_id = p_user;

  select s.plan_code into v_plan
    from public.subscriptions s
   where s.user_id = p_user
     and (s.period_start is null or s.period_start <= now())
     and ( (s.state in ('active','cancelled') and s.period_end > now())
        or (s.state = 'past_due' and s.period_end + make_interval(days => v_grace) > now()) )
   order by s.period_end desc
   limit 1;

  v_plan := coalesce(v_plan, 'free');
  if v_role = 'admin' then
    v_plan := 'admin';
    v_limits := '{}'::jsonb;
  else
    select limits into v_limits from public.plans where code = v_plan;
    v_limits := coalesce(v_limits, '{}'::jsonb);
  end if;

  select coalesce(sum(case when status = 'settled' then units_charged
                           when status = 'reserved' and created_at > now() - interval '10 minutes' then units_reserved
                           else 0 end), 0)::integer
    into v_used_day
    from public.ai_usage_events where user_id = p_user and created_at >= v_day_from;

  select coalesce(sum(case when status = 'settled' then units_charged
                           when status = 'reserved' and created_at > now() - interval '10 minutes' then units_reserved
                           else 0 end), 0)::integer
    into v_used_mon
    from public.ai_usage_events where user_id = p_user and created_at >= v_mon_from;

  v_lim_day := nullif(v_limits ->> 'ai_units_day', '')::integer;
  v_lim_mon := nullif(v_limits ->> 'ai_units_month', '')::integer;

  return jsonb_build_object(
    'plan', v_plan,
    'role', coalesce(v_role, 'student'),
    'limits', v_limits,
    'used_day', v_used_day,
    'used_month', v_used_mon,
    'remaining_day',   case when v_lim_day is null then null else greatest(v_lim_day - v_used_day, 0) end,
    'remaining_month', case when v_lim_mon is null then null else greatest(v_lim_mon - v_used_mon, 0) end
  );
end;
$$;

-- ---------------------------------------------------------------- cost estimates
create or replace function public.estimate_cost_kes(p_provider text, p_model text, p_in integer, p_out integer)
returns numeric language plpgsql stable security definer set search_path = public as
$$
declare r record; v_rate numeric;
begin
  if p_in is null and p_out is null then return null; end if;
  select * into r from public.model_cost_registry
   where provider = p_provider and model = p_model and effective_from <= current_date
   order by effective_from desc limit 1;
  if not found then return null; end if;
  if r.currency = 'KES' then v_rate := 1;
  else v_rate := nullif(public.billing_cfg('usd_kes_rate') #>> '{}', '')::numeric;
  end if;
  if v_rate is null then return null; end if;
  return round(((coalesce(p_in, 0) * r.input_per_mtok + coalesce(p_out, 0) * r.output_per_mtok) / 1000000.0) * v_rate, 4);
end;
$$;

create or replace function public.settle_ai_units(
  p_user uuid, p_request text, p_provider text default null, p_model text default null,
  p_units integer default null, p_tokens_in integer default null, p_tokens_out integer default null,
  p_ms integer default null)
returns boolean language plpgsql security definer set search_path = public as
$$
declare n integer;
begin
  update public.ai_usage_events
     set status = 'settled', units_charged = coalesce(p_units, units_reserved),
         provider = p_provider, model = p_model, tokens_in = p_tokens_in, tokens_out = p_tokens_out,
         est_cost_kes = public.estimate_cost_kes(p_provider, p_model, p_tokens_in, p_tokens_out),
         duration_ms = p_ms, settled_at = now()
   where user_id = p_user and request_id = p_request and status = 'reserved';
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- ---------------------------------------------------------------- payments
-- Step 1: a student chose a plan. The amount comes from the plans table, never from the caller.
create or replace function public.start_payment(p_user uuid, p_plan text, p_ref text, p_provider text default 'paystack')
returns jsonb language plpgsql security definer set search_path = public as
$$
declare v_plan public.plans%rowtype; n integer;
begin
  if p_user is null or p_ref is null or length(p_ref) < 8 then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;
  select * into v_plan from public.plans
   where code = p_plan and active and kind = 'student' and price_kes > 0 and period_days is not null;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_plan'); end if;

  insert into public.payment_transactions (user_id, plan_code, provider, provider_ref, amount_kes, currency)
  values (p_user, v_plan.code, p_provider, p_ref, v_plan.price_kes, 'KES')
  on conflict (provider, provider_ref) do nothing;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'reason', 'duplicate_ref'); end if;

  return jsonb_build_object('ok', true, 'amount_kes', v_plan.price_kes, 'currency', 'KES', 'period_days', v_plan.period_days);
end;
$$;

-- Webhook bookkeeping. record_webhook says whether this event still needs processing
-- (a new event, or one an earlier attempt received but never finished).
create or replace function public.record_webhook(p_provider text, p_key text)
returns jsonb language plpgsql security definer set search_path = public as
$$
declare n integer; v_done timestamptz;
begin
  insert into public.webhook_events (provider, event_key) values (p_provider, p_key)
  on conflict (provider, event_key) do nothing;
  get diagnostics n = row_count;
  if n > 0 then return jsonb_build_object('process', true, 'new', true); end if;
  select processed_at into v_done from public.webhook_events where provider = p_provider and event_key = p_key;
  return jsonb_build_object('process', v_done is null, 'new', false);
end;
$$;

create or replace function public.finish_webhook(p_provider text, p_key text, p_result text)
returns void language sql security definer set search_path = public as
$$ update public.webhook_events set processed_at = now(), result = p_result where provider = p_provider and event_key = p_key $$;

-- Step 2: the payment was verified with the provider. Activate (or extend) the plan, exactly once.
create or replace function public.complete_payment(
  p_provider text, p_ref text, p_amount_kes numeric, p_currency text,
  p_paid_at timestamptz default null, p_fee_kes numeric default null, p_raw jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as
$$
declare
  v_tx   public.payment_transactions%rowtype;
  v_plan public.plans%rowtype;
  v_cur  timestamptz;
  v_from timestamptz;
  v_to   timestamptz;
  v_sub  uuid;
begin
  select * into v_tx from public.payment_transactions where provider = p_provider and provider_ref = p_ref for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_reference'); end if;
  if v_tx.status = 'success'  then return jsonb_build_object('ok', true,  'reason', 'already_completed'); end if;
  if v_tx.status = 'refunded' then return jsonb_build_object('ok', false, 'reason', 'refunded'); end if;

  if p_currency is distinct from v_tx.currency or p_amount_kes is distinct from v_tx.amount_kes then
    update public.payment_transactions set status = 'failed', failure_reason = 'amount_mismatch', raw = p_raw, updated_at = now() where id = v_tx.id;
    insert into public.billing_audit_log (actor, action, detail)
    values ('system', 'payment_amount_mismatch', jsonb_build_object('ref', p_ref, 'expected', v_tx.amount_kes, 'got', p_amount_kes, 'currency', p_currency));
    return jsonb_build_object('ok', false, 'reason', 'amount_mismatch');
  end if;

  select * into v_plan from public.plans where code = v_tx.plan_code;

  -- extend from the later of now and the end of the student's current paid period
  select max(period_end) into v_cur from public.subscriptions
   where user_id = v_tx.user_id and state in ('active','cancelled') and period_end > now();
  v_from := greatest(now(), coalesce(v_cur, now()));
  v_to   := v_from + make_interval(days => v_plan.period_days);

  insert into public.subscriptions (user_id, plan_code, state, period_start, period_end, provider, provider_ref)
  values (v_tx.user_id, v_plan.code, 'active', v_from, v_to, p_provider, p_ref)
  returning id into v_sub;

  update public.payment_transactions
     set status = 'success', paid_at = coalesce(p_paid_at, now()), fee_kes = p_fee_kes,
         subscription_id = v_sub, raw = p_raw, updated_at = now()
   where id = v_tx.id;

  return jsonb_build_object('ok', true, 'reason', 'activated', 'plan', v_plan.code, 'period_end', v_to);
end;
$$;

-- Refunds are never automatic. This only records one the founder has approved and ended access.
create or replace function public.mark_refunded(p_provider text, p_ref text, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as
$$
declare v_tx public.payment_transactions%rowtype;
begin
  select * into v_tx from public.payment_transactions where provider = p_provider and provider_ref = p_ref for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_reference'); end if;
  if v_tx.status <> 'success' then return jsonb_build_object('ok', false, 'reason', 'not_paid'); end if;
  update public.payment_transactions set status = 'refunded', updated_at = now() where id = v_tx.id;
  update public.subscriptions set state = 'refunded', period_end = least(period_end, now()), updated_at = now() where id = v_tx.subscription_id;
  insert into public.billing_audit_log (actor, action, detail) values (coalesce(p_actor, 'unknown'), 'refund', jsonb_build_object('ref', p_ref, 'amount_kes', v_tx.amount_kes));
  return jsonb_build_object('ok', true);
end;
$$;

-- Housekeeping for a daily schedule: access already ends at period_end, this just keeps the state column honest.
create or replace function public.expire_subscriptions()
returns integer language plpgsql security definer set search_path = public as
$$
declare n integer;
begin
  update public.subscriptions set state = 'expired', updated_at = now()
   where state in ('active','cancelled') and period_end <= now();
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------- permissions: service role only
revoke all on function public.estimate_cost_kes(text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.settle_ai_units(uuid, text, text, text, integer, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.get_entitlements(uuid) from public, anon, authenticated;
revoke all on function public.start_payment(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.record_webhook(text, text) from public, anon, authenticated;
revoke all on function public.finish_webhook(text, text, text) from public, anon, authenticated;
revoke all on function public.complete_payment(text, text, numeric, text, timestamptz, numeric, jsonb) from public, anon, authenticated;
revoke all on function public.mark_refunded(text, text, text) from public, anon, authenticated;
revoke all on function public.expire_subscriptions() from public, anon, authenticated;
grant execute on function public.estimate_cost_kes(text, text, integer, integer) to service_role;
grant execute on function public.settle_ai_units(uuid, text, text, text, integer, integer, integer, integer) to service_role;
grant execute on function public.get_entitlements(uuid) to service_role;
grant execute on function public.start_payment(uuid, text, text, text) to service_role;
grant execute on function public.record_webhook(text, text) to service_role;
grant execute on function public.finish_webhook(text, text, text) to service_role;
grant execute on function public.complete_payment(text, text, numeric, text, timestamptz, numeric, jsonb) to service_role;
grant execute on function public.mark_refunded(text, text, text) to service_role;
grant execute on function public.expire_subscriptions() to service_role;