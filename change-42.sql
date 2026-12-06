-- 6 Dec 2026: iPhone deals from the Pi scraper land in HQ (Deals screen + push), alongside Pushover.
-- The Pi writes through the `deals` edge function (write key); Ethan reads/updates through the app (owner only).
create table if not exists deals (
  listing_id text primary key,
  city text,
  kind text not null default 'deal',            -- deal | damaged | review | near | check
  title text,
  model text,
  storage_gb int,
  faults jsonb not null default '[]'::jsonb,    -- plain-English fault names
  asking numeric,
  prior_asking numeric,                         -- set when the seller drops the price
  max_buy numeric,
  spread numeric,
  fee numeric,
  eric_price numeric,
  ben_price numeric,
  note text,                                    -- e.g. "$20 above your max buy price"
  message text,                                 -- ready-to-send offer text
  url text not null,
  seller_name text,
  image_url text,
  found_at timestamptz not null default now(),
  status text not null default 'new',           -- new | messaged | bought | skipped | gone
  status_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists deals_found_idx on deals (found_at desc);
alter table deals enable row level security;
drop policy if exists deals_owner on deals;
create policy deals_owner on deals for all using (is_owner()) with check (is_owner());
