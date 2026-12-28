-- "PS5 for Marco": Sydney listings sent in by the scraper + Marco's phone alerts.
-- RLS on with NO policies = nobody can read/write with the public key; only the ps5 edge function (service role) can.
create table if not exists ps5_listings (
  listing_id text primary key,
  title text,
  asking numeric not null,
  url text not null,
  suburb text,
  km numeric,
  drive_min int,
  image_url text,
  seller_first text,
  found_at timestamptz,
  offer numeric,
  message text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists ps5_push_subs (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table ps5_listings enable row level security;
alter table ps5_push_subs enable row level security;
