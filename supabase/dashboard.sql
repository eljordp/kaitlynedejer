begin;

create table if not exists public.site_settings (
  id integer primary key check (id = 1),
  owner_id uuid,
  revision integer not null default 0 check (revision >= 0),
  settings jsonb check (jsonb_typeof(settings) = 'object')
);

insert into public.site_settings (id) values (1) on conflict do nothing;

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  person text not null,
  brand text not null default '',
  email text not null,
  service text not null,
  details text not null,
  timeline text not null default '',
  budget text not null default '',
  delivery text not null default 'pending',
  request_key uuid unique
);

create index if not exists inquiries_created_at_idx on public.inquiries (created_at desc);
alter table public.site_settings enable row level security;
alter table public.inquiries enable row level security;
revoke all on public.site_settings, public.inquiries from public, anon, authenticated;
grant select, update on public.site_settings to service_role;
grant select, insert, update on public.inquiries to service_role;

commit;
