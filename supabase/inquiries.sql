-- Apply after dashboard.sql. The client hash is keyed on the server. No IP addresses are stored.
begin;
alter table public.inquiries add column if not exists client_hash text;

-- Serialize the duplicate check, rolling limits and insert in one transaction.
-- Only the request receiving 'new' can initiate the notification.
create or replace function public.dashboard_save_inquiry(p_key uuid, p_client text, p_fields jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  existing public.inquiries%rowtype;
  hour_start timestamptz := now() - interval '1 hour';
begin
  perform pg_advisory_xact_lock(hashtext('public.dashboard_save_inquiry'));
  select * into existing from public.inquiries where request_key = p_key;
  if found then
    if not (to_jsonb(existing) @> p_fields) then return 'conflict'; end if;
    return existing.delivery;
  end if;

  if (select count(*) >= 60
      or count(*) filter (where created_at > hour_start) >= 20
      or count(*) filter (where created_at > hour_start and client_hash = p_client) >= 5
      or count(*) filter (where created_at > hour_start and lower(email) = lower(p_fields->>'email')) >= 3
    from public.inquiries where created_at > now() - interval '1 day')
  then return 'limited'; end if;

  insert into public.inquiries (request_key, client_hash, person, brand, email, service, details, timeline, budget)
    values (p_key, p_client, p_fields->>'person', p_fields->>'brand', p_fields->>'email',
      p_fields->>'service', p_fields->>'details', p_fields->>'timeline', p_fields->>'budget');
  return 'new';
end;
$$;

revoke all on function public.dashboard_save_inquiry(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.dashboard_save_inquiry(uuid,text,jsonb) to service_role;
commit;
