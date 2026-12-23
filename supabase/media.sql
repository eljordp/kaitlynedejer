-- Apply after dashboard.sql. Media belongs to the pinned Auth account.
-- Ready records persist for reuse and rollback. Blob handles staging expiry.
begin;

create table if not exists public.dashboard_media (
  owner_id uuid not null references auth.users(id) on delete restrict,
  id text not null check (id ~ '^upload-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
  version integer not null check (version > 0),
  started_at timestamptz not null,
  touched_at timestamptz not null,
  active_until timestamptz,
  asset jsonb not null check (
    jsonb_typeof(asset) = 'object'
    and asset ?& array['id', 'type', 'name', 'kind', 'bytes', 'status', 'version', 'createdAt', 'updatedAt']
    and not (asset ?| array['owner_id', 'ownerId', 'owner'])
    and asset->>'id' = id and asset->'version' = to_jsonb(version)
    and asset->>'kind' in ('image', 'video')
    and asset->>'status' in ('uploading', 'queued', 'processing', 'ready', 'failed', 'cancelled')
    and jsonb_typeof(asset->'bytes') = 'number' and (asset->>'bytes')::bigint > 0
  ),
  primary key (owner_id, id)
);
create index if not exists dashboard_media_started_idx on public.dashboard_media(owner_id, started_at desc);
alter table public.dashboard_media enable row level security;
-- Only the two RPCs access this table. Direct writes would bypass the quotas.
revoke all on public.dashboard_media from public, anon, authenticated, service_role;

create or replace function public.dashboard_media_read(p_owner uuid, p_id text)
returns table(asset jsonb)
language sql stable security definer set search_path = '' as $$
  select m.asset
    from public.dashboard_media m
    join public.site_settings s on s.id = 1 and s.owner_id = m.owner_id
   where m.owner_id = p_owner and (
     m.id = p_id or (p_id is null and (
       m.asset->>'status' = 'ready' or m.started_at > now() - interval '24 hours'
       or m.touched_at > now() - interval '24 hours'
     ))
   )
   order by (m.asset->>'createdAt')::timestamptz desc, m.started_at desc;
$$;

-- Expected version 0 reserves an upload. Every other write must match the
-- current owner, ID and version and advance the version by exactly one.
create or replace function public.dashboard_media_write(p_owner uuid, p_version integer, p_asset jsonb)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  media_id text := p_asset->>'id';
  state text := p_asset->>'status';
  previous jsonb;
  stamp timestamptz;
  expires timestamptz;
  starts bigint;
  total_bytes numeric;
  busy bigint;
  ready bigint;
begin
  -- Serialize reservations, retries and completions across tabs/instances.
  -- Recheck the pin under this same lock before touching an owner's rows.
  perform 1 from public.site_settings where id = 1 and owner_id = p_owner for update;
  if not found then return 'unauthorized'; end if;
  if p_version is null or p_version < 0 or p_asset->'version' is distinct from to_jsonb(p_version + 1)
    then return 'stale'; end if;
  stamp := clock_timestamp();
  if p_version = 0 then
    if state is distinct from 'uploading' then return 'stale'; end if;
    if exists (select 1 from public.dashboard_media where owner_id = p_owner and id = media_id)
      then return 'stale'; end if;
    -- A failed or cancelled attempt still counts in the rolling 24 hours.
    select count(*), coalesce(sum((asset->>'bytes')::bigint), 0) into starts, total_bytes
      from public.dashboard_media
     where owner_id = p_owner and started_at > stamp - interval '24 hours';
    if starts >= 40 or total_bytes + (p_asset->>'bytes')::bigint > 1000000000 then return 'daily'; end if;
  else
    select asset into previous from public.dashboard_media
     where owner_id = p_owner and id = media_id and version = p_version;
    if not found or exists (
      select 1 from unnest(array['id','kind','bytes','name','type','createdAt']) as field
      where previous->field is distinct from p_asset->field
    ) then return 'stale'; end if;
  end if;

  -- Abandoned requests release capacity. A retry must recheck capacity even
  -- when its original slot has expired. Ready records have no expiry.
  expires := case
    when state = 'uploading' then stamp + interval '30 minutes'
    when state in ('queued', 'processing') then stamp + interval '15 minutes'
  end;
  if expires is not null or state = 'ready' then
    select count(*) filter (where active_until > stamp),
           count(*) filter (where asset->>'status' = 'ready')
      into busy, ready from public.dashboard_media
     where owner_id = p_owner and id <> media_id;
    if expires is not null and busy >= 4 then return 'busy'; end if;
    if busy + ready >= 200 then return 'full'; end if;
  end if;

  if p_version = 0 then
    insert into public.dashboard_media (owner_id, id, version, started_at, touched_at, active_until, asset)
      values (p_owner, media_id, 1, stamp, stamp, expires, p_asset);
  else
    update public.dashboard_media
       set asset = p_asset, version = p_version + 1, touched_at = stamp, active_until = expires
     where owner_id = p_owner and id = media_id and version = p_version;
    if not found then return 'stale'; end if;
  end if;
  return 'saved';
end;
$$;

revoke all on function public.dashboard_media_read(uuid, text) from public, anon, authenticated;
revoke all on function public.dashboard_media_write(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.dashboard_media_read(uuid, text) to service_role;
grant execute on function public.dashboard_media_write(uuid, integer, jsonb) to service_role;
commit;
