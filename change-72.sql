-- Golf irons for Ethan's dad (14 Dec 2026): Callaway Quantum irons listings sent in by the scraper + phone push subscriptions.
-- RLS on with NO policies = nobody can read/write with the public key; only the golf edge function (service role) can.
create table if not exists golf_listings (
  listing_id text primary key,
  title text,
  asking numeric,
  url text not null,
  location text,
  city text,
  seller_first text,
  found_at timestamptz,
  message text,
  summary text,
  image_url text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists golf_push_subs (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table golf_listings enable row level security;
alter table golf_push_subs enable row level security;
