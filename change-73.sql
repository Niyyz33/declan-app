-- 14 Dec 2026: seller details for the GST second-hand goods credit (name + address per phone).
-- Sellers fill a public page (seller.html) which posts to the 'seller' edge function (service role). The PUBLIC key has NO access to this table at all:
-- no insert, no select, no update, no delete. Reads: Ethan (owner) only. A partner can only ask which of their own meetups have details on file (seller_ticks, ids only).
-- Updates: owner only, and only imei / id_type / id_note (plus linking a loose wallet-card entry to a meetup, once) by trigger.
create table if not exists seller_details (
  id uuid primary key default gen_random_uuid(),
  meetup_id uuid references partner_meetups(id) on delete set null,
  seller_name text not null check (char_length(seller_name) between 2 and 120),
  seller_address text not null check (char_length(seller_address) between 8 and 300),
  seller_mobile text check (char_length(seller_mobile) <= 40),
  is_17_plus boolean not null,
  owns_phone boolean not null,
  owner_name text check (char_length(owner_name) <= 120),
  owner_address text check (char_length(owner_address) <= 300),
  how_acquired text check (char_length(how_acquired) <= 400),
  declared boolean not null check (declared),
  signed_name text not null check (char_length(signed_name) between 2 and 120),
  phone_note text check (char_length(phone_note) <= 200),   -- generic wallet card: which phone / when
  signed_at timestamptz not null default now(),
  imei text check (char_length(imei) <= 20),
  id_type text check (char_length(id_type) <= 60),
  id_note text check (char_length(id_note) <= 200)
);
create unique index if not exists seller_details_one_per_meetup on seller_details (meetup_id) where meetup_id is not null;
create index if not exists seller_details_signed on seller_details (signed_at desc);
alter table seller_details enable row level security;
drop policy if exists seller_read on seller_details;
create policy seller_read on seller_details for select using (is_owner());  -- addresses: Ethan only. Partners get a plain tick via seller_ticks() below, never the address.
-- which of MY meetups have details on file (ids only)
create or replace function seller_ticks() returns setof uuid language sql security definer set search_path = public stable as $$
  select s.meetup_id from seller_details s join partner_meetups m on m.id = s.meetup_id
  where s.meetup_id is not null and (is_owner() or m.partner_id = auth.uid());
$$;
revoke all on function seller_ticks() from public, anon;
grant execute on function seller_ticks() to authenticated;
drop policy if exists seller_owner_update on seller_details;
create policy seller_owner_update on seller_details for update using (is_owner()) with check (is_owner());
-- no insert / delete policies: only the edge function (service role) inserts; nobody deletes through the public key.
create or replace function guard_seller_updates() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.id is distinct from old.id or (old.meetup_id is not null and new.meetup_id is distinct from old.meetup_id) or new.seller_name is distinct from old.seller_name
     or new.seller_address is distinct from old.seller_address or new.seller_mobile is distinct from old.seller_mobile or new.is_17_plus is distinct from old.is_17_plus
     or new.owns_phone is distinct from old.owns_phone or new.owner_name is distinct from old.owner_name or new.owner_address is distinct from old.owner_address
     or new.how_acquired is distinct from old.how_acquired or new.declared is distinct from old.declared or new.signed_name is distinct from old.signed_name
     or new.phone_note is distinct from old.phone_note or new.signed_at is distinct from old.signed_at then
    raise exception 'The seller''s declaration can''t be changed';
  end if;
  return new;
end $$;
drop trigger if exists seller_guard on seller_details;
create trigger seller_guard before update on seller_details for each row execute function guard_seller_updates();
revoke all on seller_details from anon;
alter table seller_details add column if not exists price_cents int check (price_cents is null or price_cents >= 0);  -- what Ethan paid for this phone (owner fills in)
