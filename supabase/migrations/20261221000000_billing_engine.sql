-- Billing engine foundation: configuration, plans, subscriptions, an AI usage ledger and the atomic
-- reserve / settle / release functions that enforce allowances.
--
-- Nothing here changes behaviour by itself. The "ask" function only uses these functions when the
-- app_config row 'billing_engine' is 'observe' (record usage, never refuse) or 'enforce' (refuse at the limit).
-- It starts as 'off'.
--
-- Every number (prices, allowances, weights, time zone, grace period) lives in a table, so it can be changed
-- with an UPDATE instead of a deploy. The seeded plan values are HYPOTHESES (is_hypothesis = true), to be
-- replaced once real cost and survey data exist.
--
-- Only the service role (edge functions) can write. Students can read their own profile and subscriptions,
-- and anyone can read the list of active plans.

-- ---------------------------------------------------------------- configuration
create table if not exists public.app_config (
  key        text primary key,
  value      jsonb not null,
  note       text,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
revoke all on table public.app_config from anon, authenticated;

insert into public.app_config (key, value, note) values
  ('billing_engine',     '"off"'::jsonb,            'off | observe | enforce'),
  ('quota_timezone',     '"Africa/Nairobi"'::jsonb, 'daily and monthly allowances reset at midnight in this time zone'),
  ('past_due_grace_days','5'::jsonb,                'days of plan access after a failed renewal'),
  ('ai_unit_weights',    '{"theory":1,"followup":1,"extract":1,"table":1,"problem":2,"diagram":3,"hard":5,"reading":1,"formula":2}'::jsonb,
                                                    'AI units charged per operation (hypothesis, to be tuned)')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- plans
create table if not exists public.plans (
  code          text primary key,
  kind          text not null check (kind in ('free','student','lecturer','institution')),
  period_days   integer check (period_days is null or period_days > 0),
  price_kes     numeric(10,2) check (price_kes is null or price_kes >= 0),
  limits        jsonb not null default '{}'::jsonb,   -- a missing or null limit means unlimited
  is_hypothesis boolean not null default true,
  active        boolean not null default true,
  updated_at    timestamptz not null default now()
);
alter table public.plans enable row level security;
revoke all on table public.plans from anon, authenticated;
grant select on table public.plans to anon, authenticated;
drop policy if exists plans_read_active on public.plans;
create policy plans_read_active on public.plans for select to anon, authenticated using (active);

insert into public.plans (code, kind, period_days, price_kes, limits) values
  ('free',             'free',    null, 0,
   '{"ai_units_day":5,"ai_units_month":30,"max_concurrent":1,"saved_projects":5,"exports_month":3,"upload_mb":10}'),
  ('student_exam_week','student', 7,    99,
   '{"ai_units_day":15,"ai_units_month":150,"max_concurrent":2,"saved_projects":50,"upload_mb":15}'),
  ('student_month',    'student', 30,   249,
   '{"ai_units_day":15,"ai_units_month":150,"max_concurrent":2,"saved_projects":50,"upload_mb":15}'),
  ('student_semester', 'student', 120,  899,
   '{"ai_units_day":15,"ai_units_month":150,"max_concurrent":2,"saved_projects":50,"upload_mb":15}'),
  ('student_year',     'student', 365,  1499,
   '{"ai_units_day":15,"ai_units_month":150,"max_concurrent":2,"saved_projects":50,"upload_mb":15}')
on conflict (code) do nothing;

-- ---------------------------------------------------------------- profiles and subscriptions
create table if not exists public.profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  role       text not null default 'student' check (role in ('student','lecturer','institution_admin','admin')),
  full_name  text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
drop policy if exists profiles_read_own on public.profiles;
create policy profiles_read_own on public.profiles for select to authenticated using (auth.uid() = user_id);

create table if not exists public.subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  plan_code    text not null references public.plans(code),
  state        text not null default 'pending'
               check (state in ('pending','active','past_due','cancelled','expired','suspended','refunded')),
  period_start timestamptz,
  period_end   timestamptz,
  provider     text,
  provider_ref text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists idx_subscriptions_user on public.subscriptions (user_id, period_end desc);
create unique index if not exists uq_subscriptions_provider_ref on public.subscriptions (provider, provider_ref) where provider_ref is not null;
alter table public.subscriptions enable row level security;
revoke all on table public.subscriptions from anon, authenticated;
grant select on table public.subscriptions to authenticated;
drop policy if exists subscriptions_read_own on public.subscriptions;
create policy subscriptions_read_own on public.subscriptions for select to authenticated using (auth.uid() = user_id);

-- ---------------------------------------------------------------- usage ledger
create table if not exists public.ai_usage_events (
  id             bigint generated always as identity primary key,
  user_id        uuid not null references auth.users(id) on delete cascade,
  request_id     text not null,
  mode           text not null,
  units_reserved integer not null check (units_reserved >= 0),
  units_charged  integer not null default 0 check (units_charged >= 0),
  status         text not null default 'reserved' check (status in ('reserved','settled','released')),
  enforced       boolean not null default true,
  provider       text,
  model          text,
  tokens_in      integer,
  tokens_out     integer,
  est_cost_kes   numeric(12,4),
  duration_ms    integer,
  created_at     timestamptz not null default now(),
  settled_at     timestamptz,
  unique (user_id, request_id)
);
create index if not exists idx_ai_usage_user_time on public.ai_usage_events (user_id, created_at desc);
alter table public.ai_usage_events enable row level security;
revoke all on table public.ai_usage_events from anon, authenticated;

-- prices per million tokens, kept in the database so they can change without a deploy
create table if not exists public.model_cost_registry (
  id              bigint generated always as identity primary key,
  provider        text not null,
  model           text not null,
  input_per_mtok  numeric(12,4) not null,
  output_per_mtok numeric(12,4) not null,
  currency        text not null default 'USD',
  effective_from  date not null default current_date,
  unique (provider, model, effective_from)
);
alter table public.model_cost_registry enable row level security;
revoke all on table public.model_cost_registry from anon, authenticated;

-- ---------------------------------------------------------------- functions
create or replace function public.billing_cfg(p_key text)
returns jsonb language sql stable security definer set search_path = public as
$$ select value from public.app_config where key = p_key $$;

-- What a user may do right now, and what is left of it.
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

  -- a settled call counts its charge; a reservation counts for ten minutes (so a crash cannot lock units forever)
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

-- Reserve units for one request. Safe under concurrency (one lock per user) and safe to repeat (same request id).
-- p_enforce = false records the usage but never refuses ("observe" mode).
create or replace function public.reserve_ai_units(
  p_user uuid, p_request text, p_mode text, p_units integer, p_enforce boolean default true)
returns jsonb language plpgsql security definer set search_path = public as
$$
declare
  v_ent     jsonb;
  v_ex      public.ai_usage_events%rowtype;
  v_had     boolean;
  v_lim_day integer;
  v_lim_mon integer;
  v_max_c   integer;
  v_running integer;
begin
  if p_user is null or p_request is null or length(p_request) = 0 or p_units is null or p_units < 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));

  select * into v_ex from public.ai_usage_events where user_id = p_user and request_id = p_request;
  v_had := found;
  if v_had and v_ex.status <> 'released' then
    return jsonb_build_object('ok', true, 'reason', 'duplicate', 'status', v_ex.status);
  end if;

  v_ent := public.get_entitlements(p_user);

  if p_enforce then
    v_lim_day := nullif(v_ent -> 'limits' ->> 'ai_units_day', '')::integer;
    v_lim_mon := nullif(v_ent -> 'limits' ->> 'ai_units_month', '')::integer;
    v_max_c   := nullif(v_ent -> 'limits' ->> 'max_concurrent', '')::integer;

    if v_lim_day is not null and (v_ent ->> 'used_day')::integer + p_units > v_lim_day then
      return jsonb_build_object('ok', false, 'reason', 'allowance_day', 'entitlements', v_ent);
    end if;
    if v_lim_mon is not null and (v_ent ->> 'used_month')::integer + p_units > v_lim_mon then
      return jsonb_build_object('ok', false, 'reason', 'allowance_month', 'entitlements', v_ent);
    end if;
    if v_max_c is not null then
      select count(*) into v_running from public.ai_usage_events
       where user_id = p_user and status = 'reserved' and created_at > now() - interval '2 minutes' and request_id <> p_request;
      if v_running >= v_max_c then
        return jsonb_build_object('ok', false, 'reason', 'concurrent', 'entitlements', v_ent);
      end if;
    end if;
  end if;

  if v_had then
    update public.ai_usage_events
       set status = 'reserved', units_reserved = p_units, units_charged = 0, mode = p_mode,
           enforced = p_enforce, created_at = now(), settled_at = null
     where id = v_ex.id;
  else
    insert into public.ai_usage_events (user_id, request_id, mode, units_reserved, enforced)
    values (p_user, p_request, p_mode, p_units, p_enforce);
  end if;

  return jsonb_build_object('ok', true, 'reason', 'reserved', 'entitlements', v_ent);
end;
$$;

-- The call succeeded: charge it, and record which provider and model answered.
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
         duration_ms = p_ms, settled_at = now()
   where user_id = p_user and request_id = p_request and status = 'reserved';
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- The call failed with no answer: give the units back.
create or replace function public.release_ai_units(p_user uuid, p_request text)
returns boolean language plpgsql security definer set search_path = public as
$$
declare n integer;
begin
  update public.ai_usage_events
     set status = 'released', units_charged = 0, settled_at = now()
   where user_id = p_user and request_id = p_request and status = 'reserved';
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- only the service role (edge functions) may call these
revoke all on function public.billing_cfg(text) from public, anon, authenticated;
revoke all on function public.get_entitlements(uuid) from public, anon, authenticated;
revoke all on function public.reserve_ai_units(uuid, text, text, integer, boolean) from public, anon, authenticated;
revoke all on function public.settle_ai_units(uuid, text, text, text, integer, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.release_ai_units(uuid, text) from public, anon, authenticated;
grant execute on function public.billing_cfg(text) to service_role;
grant execute on function public.get_entitlements(uuid) to service_role;
grant execute on function public.reserve_ai_units(uuid, text, text, integer, boolean) to service_role;
grant execute on function public.settle_ai_units(uuid, text, text, text, integer, integer, integer, integer) to service_role;
grant execute on function public.release_ai_units(uuid, text) to service_role;