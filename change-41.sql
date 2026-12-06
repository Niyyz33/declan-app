-- Xbox for James: listings sent in by the scraper + James's phone push subscriptions.
-- RLS on with NO policies = nobody can read/write with the public key; only the xbox edge function (service role) can.
create table if not exists xbox_listings (
  listing_id text primary key,
  model text not null,
  title text,
  asking numeric,
  url text not null,
  location text,
  seller_first text,
  found_at timestamptz,
  offer numeric,
  message text,
  typical numeric,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists xbox_push_subs (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table xbox_listings enable row level security;
alter table xbox_push_subs enable row level security;
