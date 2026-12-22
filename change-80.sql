-- 22 Dec 2026: the hour-before alert asks Aston to send the confirmation message, and records that he did.
alter table partner_consoles add column if not exists confirm_sent_at timestamptz;

create or replace function guard_console() returns trigger language plpgsql security definer set search_path = public as $$
declare spread int;
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not is_owner() then
    if old.status = 'booked' and new.status = 'booked' then
      if (to_jsonb(new) - array['confirm_sent_at','commission_cents']) <> (to_jsonb(old) - array['confirm_sent_at','commission_cents']) then raise exception 'Ask Ethan to change this one'; end if;
      new.confirm_sent_at := coalesce(old.confirm_sent_at, now());
    elsif old.status = 'booked' and new.status in ('bought','nosale') then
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
create or replace function console_alerts() returns trigger language plpgsql security definer set search_path = public as $$
declare who text; owed int; when_text text; tag text := 'console:' || new.id; link text := './va.html?go=consoles&c=' || new.id;
begin
  select split_part(name,' ',1) into who from partners where id = new.partner_id;
  when_text := coalesce(to_char(new.pickup_at at time zone 'Australia/Brisbane', 'Dy FMDD Mon, FMHH12:MIam'), 'time to be confirmed');
  if tg_op = 'INSERT' or new.pickup_at is distinct from old.pickup_at or new.status is distinct from old.status then
    delete from owner_reminders where ref = tag and sent_at is null;
    if new.status = 'booked' then
      insert into owner_reminders (remind_at, title, body, url, to_partner, ref)
        values (now(), 'Boss said: console pickup booked', new.model || ', ' || when_text || case when new.location <> '' then ', ' || new.location else '' end
          || case when new.pickup_at > now() and new.pickup_at - interval '1 hour' <= now() then '. It is soon, send the confirmation message now.' else '' end, link, new.partner_id, tag);
      if new.pickup_at - interval '1 hour' > now() then
        insert into owner_reminders (remind_at, title, body, url, to_partner, ref)
          values (new.pickup_at - interval '1 hour', 'Boss said: send the confirmation message now', new.model || ' in 1 hour' || case when new.location <> '' then ' at ' || new.location else '' end || '. Tap to text ' || new.seller_name || '.', link, new.partner_id, tag);
      end if;
    end if;
  elsif new.confirm_sent_at is distinct from old.confirm_sent_at then
    delete from owner_reminders where ref = tag and sent_at is null and to_partner is not null;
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
