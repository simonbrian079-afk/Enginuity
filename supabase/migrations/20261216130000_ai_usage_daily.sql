-- Daily AI usage per student and scope. The "ask" function already calls bump_ai_usage, but the function
-- did not exist, so the daily limit was never applied. This creates it.
--
-- Only the service role (the edge functions) may use the table and the function. Students cannot read or
-- change counts, and cannot bump somebody else's count.

create table if not exists public.ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null default ((now() at time zone 'utc')::date),
  scope   text not null default 'ask',
  count   integer not null default 0,
  primary key (user_id, day, scope)
);

alter table public.ai_usage_daily enable row level security;
-- no policies on purpose: no anon or authenticated access at all

create or replace function public.bump_ai_usage(p_user uuid, p_scope text default 'ask', p_by integer default 1)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v integer;
begin
  insert into public.ai_usage_daily as u (user_id, day, scope, count)
  values (p_user, (now() at time zone 'utc')::date, p_scope, p_by)
  on conflict (user_id, day, scope) do update set count = u.count + p_by
  returning u.count into v;
  return v;
end;
$$;

revoke all on function public.bump_ai_usage(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.bump_ai_usage(uuid, text, integer) to service_role;
revoke all on table public.ai_usage_daily from anon, authenticated;