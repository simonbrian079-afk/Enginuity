-- Refund requests: the database decides eligibility, a person approves. Safe to run again.
create table if not exists public.refund_requests (
  provider_ref text primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  verdict      text not null check (verdict in ('eligible','review')),
  units_used   integer not null,
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  decided_at   timestamptz
);
alter table public.refund_requests enable row level security;
revoke all on table public.refund_requests from anon, authenticated;
grant select on table public.refund_requests to authenticated;
drop policy if exists refund_requests_read_own on public.refund_requests;
create policy refund_requests_read_own on public.refund_requests for select to authenticated using (auth.uid() = user_id);

create or replace function public.request_refund(p_ref text)
returns jsonb language plpgsql security definer set search_path = public as
$$
declare
  v_user uuid := auth.uid();
  v_tx public.payment_transactions%rowtype;
  v_used integer;
  v_verdict text := 'eligible';
begin
  if v_user is null then return jsonb_build_object('ok', false, 'reason', 'not_signed_in'); end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  select * into v_tx from public.payment_transactions where provider_ref = p_ref and user_id = v_user;
  if not found or v_tx.status <> 'success' then return jsonb_build_object('ok', false, 'reason', 'not_refundable'); end if;
  if exists (select 1 from public.refund_requests where provider_ref = p_ref) then
    return jsonb_build_object('ok', false, 'reason', 'already_requested');
  end if;
  if v_tx.paid_at is null or now() > v_tx.paid_at + interval '3 days' then
    return jsonb_build_object('ok', false, 'reason', 'too_late');
  end if;

  select coalesce(sum(case when status = 'settled' then units_charged
                           when status = 'reserved' and created_at > now() - interval '10 minutes' then units_reserved
                           else 0 end), 0)::integer
    into v_used from public.ai_usage_events where user_id = v_user and created_at >= v_tx.paid_at;
  if v_used > 20 then return jsonb_build_object('ok', false, 'reason', 'used_too_much'); end if;

  if exists (select 1 from public.payment_transactions where user_id = v_user and status = 'refunded' and updated_at > now() - interval '12 months')
     or exists (select 1 from public.refund_requests where user_id = v_user and status = 'pending') then
    v_verdict := 'review';
  end if;

  insert into public.refund_requests (provider_ref, user_id, verdict, units_used) values (p_ref, v_user, v_verdict, v_used);
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.request_refund(text) from public, anon;
grant execute on function public.request_refund(text) to authenticated;

-- For you only, from the SQL editor. Approve AFTER making the refund in Paystack.
create or replace function public.decide_refund(p_ref text, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = public as
$$
declare
  v_sub public.subscriptions%rowtype;
  v_res jsonb;
  v_unused interval;
begin
  perform 1 from public.refund_requests where provider_ref = p_ref and status = 'pending' for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_pending_request'); end if;

  if p_approve then
    select s.* into v_sub from public.subscriptions s
      join public.payment_transactions t on t.subscription_id = s.id where t.provider_ref = p_ref;
    v_res := public.mark_refunded('paystack', p_ref, 'founder');
    if (v_res ->> 'ok')::boolean is not true then return v_res; end if;
    -- plans bought on top of the refunded one move up, so there is no gap
    v_unused := v_sub.period_end - greatest(now(), v_sub.period_start);
    if v_unused > interval '0' then
      update public.subscriptions set period_start = period_start - v_unused, period_end = period_end - v_unused, updated_at = now()
       where user_id = v_sub.user_id and id <> v_sub.id and state in ('active','cancelled') and period_start >= v_sub.period_end;
    end if;
  end if;

  update public.refund_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
   where provider_ref = p_ref;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.decide_refund(text, boolean) from public, anon, authenticated;