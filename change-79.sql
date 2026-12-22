-- 22 Dec 2026: Aston's consoles. Ethan lands the deal and books the pickup; Aston buys, lists and sells it;
-- Ethan lends the money and takes a commission (Declan's bands on the spread), tallied as what Aston owes.
alter table partners add column if not exists consoles boolean not null default false;
alter table owner_reminders add column if not exists ref text;

-- Ethan's opening prices (18 Dec). Resale guide = opening + $150, most to pay = opening + $50.
create table if not exists console_prices (model text primary key, open_cents int not null, sort int not null default 0);
insert into console_prices (model, open_cents, sort) values
  ('PS5 Disc',60000,1),('PS5 Digital',57000,2),('PS5 Slim Disc',65000,3),('PS5 Slim Digital',57000,4),('PS5 Pro',80000,5),
  ('Xbox Series S 512GB',30000,6),('Xbox Series S 1TB',40000,7),('Xbox Series X',50000,8),('Xbox Series X Digital',50000,9),
  ('Switch OLED',12000,10),('Switch',10000,11),('Switch Lite',7000,12),('Switch 2',45000,13)
on conflict (model) do nothing;

create table if not exists partner_consoles (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners(id),
  model text not null references console_prices(model),
  status text not null default 'booked' check (status in ('booked','bought','sold','nosale','cancelled')),
  agreed_cents int check (agreed_cents >= 0),
  seller_name text not null default '',
  seller_contact text not null default '',
  location text not null default '',
  pickup_at timestamptz,
  note text not null default '',
  listing_url text not null default '',
  paid_cents int check (paid_cents >= 0),
  commission_cents int,
  bought_at timestamptz,
  sold_cents int check (sold_cents >= 0),
  sold_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists loan_entries (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners(id),
  kind text not null check (kind in ('lent','repaid')),
  cents int not null check (cents > 0),
  note text not null default '',
  at timestamptz not null default now()
);

alter table console_prices enable row level security;
alter table partner_consoles enable row level security;
alter table loan_entries enable row level security;

drop policy if exists console_prices_read on console_prices;
create policy console_prices_read on console_prices for select using (is_owner() or exists (select 1 from partners p where p.id = auth.uid() and p.consoles));
drop policy if exists console_prices_owner on console_prices;
create policy console_prices_owner on console_prices for all using (is_owner()) with check (is_owner());

drop policy if exists consoles_owner on partner_consoles;
create policy consoles_owner on partner_consoles for all using (is_owner()) with check (is_owner());
drop policy if exists consoles_partner_read on partner_consoles;
create policy consoles_partner_read on partner_consoles for select using (partner_id = auth.uid());
drop policy if exists consoles_partner_update on partner_consoles;
create policy consoles_partner_update on partner_consoles for update using (partner_id = auth.uid()) with check (partner_id = auth.uid());

drop policy if exists loan_owner on loan_entries;
create policy loan_owner on loan_entries for all using (is_owner()) with check (is_owner());
drop policy if exists loan_partner_read on loan_entries;
create policy loan_partner_read on loan_entries for select using (partner_id = auth.uid());

-- The server, not the phone, decides the commission, and limits what a partner can change.
create or replace function guard_console() returns trigger language plpgsql security definer set search_path = public as $$
declare spread int;
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not is_owner() then
    if old.status = 'booked' and new.status in ('bought','nosale') then
      if (to_jsonb(new) - array['status','paid_cents','commission_cents','bought_at']) <> (to_jsonb(old) - array['status','paid_cents','commission_cents','bought_at']) then raise exception 'Only the price paid can be changed'; end if;
      new.bought_at := case when new.status = 'bought' then now() end;
      if new.status = 'nosale' then new.paid_cents := null; end if;
    elsif old.status = 'bought' and new.status = 'sold' then
      if (to_jsonb(new) - array['status','sold_cents','sold_at']) <> (to_jsonb(old) - array['status','sold_cents','sold_at']) then raise exception 'Only the sale price can be changed'; end if;
      if new.sold_cents is null then raise exception 'Enter what it sold for'; end if;
      new.sold_at := now();
    else
      raise exception 'Ask Ethan to change this one';
    end if;
  end if;
  if new.status in ('bought','sold') then
    if new.paid_cents is null then raise exception 'Enter what was paid'; end if;
    new.bought_at := coalesce(new.bought_at, now());
    -- locked at pickup: worked out again only if the price paid (or the model) is corrected
    if tg_op = 'INSERT' or new.commission_cents is null or new.paid_cents is distinct from old.paid_cents or new.model <> old.model then
      select open_cents + 15000 - new.paid_cents into spread from console_prices where model = new.model;
      new.commission_cents := case when spread >= 30000 then 12500 when spread >= 25000 then 10000 when spread >= 20000 then 7500
                                   when spread >= 15000 then 5500 when spread >= 10000 then 4500 else 3000 end;
    else
      new.commission_cents := old.commission_cents;
    end if;
  else
    new.commission_cents := null;
  end if;
  return new;
end $$;
drop trigger if exists consoles_guard on partner_consoles;
create trigger consoles_guard before insert or update on partner_consoles for each row execute function guard_console();

-- Alerts: Aston hears about a new pickup (and an hour before); Ethan hears what happened.
create or replace function console_alerts() returns trigger language plpgsql security definer set search_path = public as $$
declare who text; owed int; when_text text; tag text := 'console:' || new.id;
begin
  select split_part(name,' ',1) into who from partners where id = new.partner_id;
  when_text := coalesce(to_char(new.pickup_at at time zone 'Australia/Brisbane', 'Dy FMDD Mon, FMHH12:MIam'), 'time to be confirmed');
  if tg_op = 'INSERT' or new.pickup_at is distinct from old.pickup_at or new.status is distinct from old.status then
    delete from owner_reminders where ref = tag and sent_at is null;
    if new.status = 'booked' then
      insert into owner_reminders (remind_at, title, body, to_partner, ref)
        values (now(), 'Boss said: console pickup booked', new.model || ', ' || when_text || case when new.location <> '' then ', ' || new.location else '' end, new.partner_id, tag);
      if new.pickup_at - interval '1 hour' > now() then
        insert into owner_reminders (remind_at, title, body, to_partner, ref)
          values (new.pickup_at - interval '1 hour', 'Boss said: console pickup in 1 hour', new.model || case when new.location <> '' then ' at ' || new.location else '' end, new.partner_id, tag);
      end if;
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status and auth.uid() is not null and not is_owner() then
    select coalesce((select sum(case when kind = 'lent' then cents else -cents end) from loan_entries where partner_id = new.partner_id),0)
         + coalesce((select sum(commission_cents) from partner_consoles where partner_id = new.partner_id and status in ('bought','sold')),0) into owed;
    insert into owner_reminders (remind_at, title, body, url, ref) values (now(),
      who || case new.status when 'bought' then ' bought a ' when 'sold' then ' sold a ' else ' didn''t buy the ' end || new.model,
      case new.status
        when 'bought' then 'Paid $' || round(new.paid_cents / 100.0) || ', your commission $' || round(new.commission_cents / 100.0) || '. ' || who || ' owes you $' || round(owed / 100.0)
        when 'sold' then 'Sold for $' || round(new.sold_cents / 100.0) || '. ' || who || ' owes you $' || round(owed / 100.0)
        else 'Pickup closed with no purchase' end,
      './?go=consoles', tag);
  end if;
  return new;
end $$;
drop trigger if exists consoles_alerts on partner_consoles;
create trigger consoles_alerts after insert or update on partner_consoles for each row execute function console_alerts();

update partners set consoles = true where name = 'Aston' and role = 'va';
