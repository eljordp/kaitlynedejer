-- Apply once alongside dashboard.sql. Reapplying preserves the rate limits.
-- /api/manage uses SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY
-- on the server. Set ADMIN_EMAIL and RESEND_API_KEY. The default Resend test
-- sender can reach only the account owner. Set RESEND_FROM to a verified sender
-- for a different recipient. Supabase generates the code without sending mail.
-- The first confirmed sign-in pins the Supabase user ID in site_settings.
-- Sends are limited to 1 per minute, 5 per hour and 20 per day.
-- Verification allows 6 attempts per 10 minutes. Only timestamps are retained.
begin;

create table if not exists public.dashboard_login_limits (
  action text primary key check (action in ('login','verify')),
  attempts timestamptz[] not null default '{}'
);
insert into public.dashboard_login_limits (action) values ('login'), ('verify') on conflict do nothing;
alter table public.dashboard_login_limits enable row level security;
revoke all on public.dashboard_login_limits from public, anon, authenticated;
grant select, update on public.dashboard_login_limits to service_role;

-- A single owner mailbox. Serialize attempts across all function instances, including cold starts.
create or replace function public.dashboard_try_login(p_action text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  hits timestamptz[];
  stamp timestamptz;
begin
  select attempts into strict hits from public.dashboard_login_limits where action = p_action for update;
  stamp := clock_timestamp();
  hits := array(select t from unnest(hits) t where t > stamp - case when p_action = 'login'
    then interval '1 day' else interval '10 minutes' end);
  if p_action = 'login' then
    if cardinality(hits) >= 20
      or (select count(*) from unnest(hits) t where t > stamp - interval '1 hour') >= 5
      or exists (select from unnest(hits) t where t > stamp - interval '1 minute')
    then return false; end if;
  elsif cardinality(hits) >= 6 then return false;
  end if;
  update public.dashboard_login_limits set attempts = array_append(hits, stamp) where action = p_action;
  return true;
end;
$$;

revoke all on function public.dashboard_try_login(text) from public, anon, authenticated;
grant execute on function public.dashboard_try_login(text) to service_role;
commit;
