-- 24 Dec 2026: Ethan can book console pickups for himself (no commission, his own reminders), and
-- Aston's "I'm here" alert now asks in plain words.
create or replace function guard_console() returns trigger language plpgsql security definer set search_path = public as $$
declare spread int; allowed text[];
begin
  if tg_op = 'UPDATE' and new.sale_at is distinct from old.sale_at then new.here_at := null; new.them_at := null; end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and not is_owner() then
    if old.status = new.status and old.status in ('booked','bought','sold') then
      -- on an open card Aston can only: say he has arrived, mark the confirmation sent, or mark a review asked
      allowed := array['here_at','commission_cents'] || case when old.status = 'booked' then array['confirm_sent_at'] else array['review_buy_at','review_sell_at'] end;
      if (to_jsonb(new) - allowed) <> (to_jsonb(old) - allowed) then raise exception 'Ask Ethan to change this one'; end if;
      if new.confirm_sent_at is distinct from old.confirm_sent_at then new.confirm_sent_at := coalesce(old.confirm_sent_at, now()); end if;
      if new.here_at is distinct from old.here_at then new.here_at := coalesce(old.here_at, now()); end if;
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
  -- bought: the pickup's arrival marks do not carry over to the sale
  if tg_op = 'UPDATE' and old.status = 'booked' and new.status = 'bought' then new.here_at := null; new.them_at := null; end if;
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
  -- Ethan's own console: there is nobody to pay a commission
  if new.commission_cents is not null and exists (select 1 from partners where id = new.partner_id and role = 'owner') then new.commission_cents := 0; end if;
  return new;
end $$;
create or replace function console_alerts() returns trigger language plpgsql security definer set search_path = public as $$
declare other text; who text; owed int; when_text text; tag text := 'console:' || new.id; link text := './consoles.html?go=consoles&c=' || new.id;
begin
  select split_part(name,' ',1) into who from partners where id = new.partner_id;
  if exists (select 1 from partners where id = new.partner_id and role = 'owner') then
    if tg_op = 'INSERT' or new.pickup_at is distinct from old.pickup_at or new.status is distinct from old.status then
      delete from owner_reminders where ref = tag and sent_at is null;
      if new.status = 'booked' and new.pickup_at - interval '1 hour' > now() then
        insert into owner_reminders (remind_at, title, body, url, ref)
          values (new.pickup_at - interval '1 hour', 'Your console pickup in 1 hour',
            new.model || ' with ' || coalesce(nullif(new.seller_name, ''), 'the seller') || coalesce('. Pay $' || round(new.agreed_cents / 100.0), '') || case when new.note <> '' then '. ' || left(new.note, 90) else '' end || case when new.location <> '' then '. ' || new.location else '' end,
            './hq.html?go=consoles&c=' || new.id, tag);
      end if;
    end if;
    if tg_op = 'UPDATE' and new.sale_at is distinct from old.sale_at then
      delete from owner_reminders where ref = 'consale:' || new.id and sent_at is null;
      if new.sale_at - interval '1 hour' > now() and new.status = 'bought' then
        insert into owner_reminders (remind_at, title, body, url, ref)
          values (new.sale_at - interval '1 hour', 'Your console sale in 1 hour', new.model || case when new.buyer_name <> '' then ' to ' || new.buyer_name else '' end || case when new.sale_location <> '' then ' at ' || new.sale_location else '' end, './hq.html?go=consoles&c=' || new.id, 'consale:' || new.id);
      end if;
    end if;
    return new;
  end if;
  when_text := coalesce(to_char(new.pickup_at at time zone 'Australia/Brisbane', 'Dy FMDD Mon, FMHH12:MIam'), 'time to be confirmed');
  if tg_op = 'INSERT' or new.pickup_at is distinct from old.pickup_at or new.status is distinct from old.status then
    delete from owner_reminders where ref = tag and sent_at is null;
    if new.status = 'booked' then
      insert into owner_reminders (remind_at, title, body, url, to_partner, ref)
        values (now(), 'Boss said: console pickup booked', new.model || ', ' || when_text || case when new.location <> '' then ', ' || new.location else '' end
          || case when new.pickup_at > now() and new.pickup_at - interval '1 hour' <= now() then '. It is soon, send the confirmation message now.' else '' end, link, new.partner_id, tag);
      if new.pickup_at - interval '1 hour' > now() then
        insert into owner_reminders (remind_at, title, body, url, to_partner, ref)
          values (new.pickup_at - interval '1 hour', case when new.seller_contact <> '' then 'Boss said: send the confirmation message now' else 'Boss said: console pickup in 1 hour' end,
            new.model || ' in 1 hour' || case when new.location <> '' then ' at ' || new.location else '' end || case when new.seller_contact <> '' then '. Tap to text ' || new.seller_name || '.' else '. Press I''m here when you arrive.' end, link, new.partner_id, tag);
        if new.seller_contact = '' then
          insert into owner_reminders (remind_at, title, body, url, ref)
            values (new.pickup_at - interval '1 hour', who || '''s pickup is in 1 hour', new.model || ': no number saved, so message ' || coalesce(nullif(new.seller_name, ''), 'the seller') || ' to confirm.', './hq.html?go=consoles&c=' || new.id, tag);
        end if;
      end if;
    end if;
  elsif new.confirm_sent_at is distinct from old.confirm_sent_at then
    delete from owner_reminders where ref = tag and sent_at is null and to_partner is not null;
  end if;
  if tg_op = 'UPDATE' then
    other := case when new.status = 'booked' then 'seller' else 'buyer' end;
    if new.sale_at is distinct from old.sale_at or (new.status is distinct from old.status and new.status = 'sold') then
      delete from owner_reminders where ref = 'consale:' || new.id and sent_at is null;
      if new.sale_at is not null and new.status = 'bought' then
        insert into owner_reminders (remind_at, title, body, url, to_partner, ref)
          values (now(), 'Boss said: console buyer booked', new.model || ', ' || to_char(new.sale_at at time zone 'Australia/Brisbane', 'Dy FMDD Mon, FMHH12:MIam') || case when new.sale_location <> '' then ', ' || new.sale_location else '' end, link, new.partner_id, 'consale:' || new.id);
        if new.sale_at - interval '1 hour' > now() then
          insert into owner_reminders (remind_at, title, body, url, to_partner, ref)
            values (new.sale_at - interval '1 hour', 'Boss said: console buyer in 1 hour', new.model || case when new.sale_location <> '' then ' at ' || new.sale_location else '' end || '. Press I''m here when you arrive.', link, new.partner_id, 'consale:' || new.id);
          if new.buyer_contact = '' then
            insert into owner_reminders (remind_at, title, body, url, ref)
              values (new.sale_at - interval '1 hour', who || '''s sale is in 1 hour', new.model || ': no number saved, so message ' || coalesce(nullif(new.buyer_name, ''), 'the buyer') || ' to confirm.', './hq.html?go=consoles&c=' || new.id, 'consale:' || new.id);
          end if;
        end if;
      end if;
    end if;
    if new.here_at is not null and new.here_at is distinct from old.here_at and auth.uid() is not null and not is_owner() then
      insert into owner_reminders (remind_at, title, body, url, ref)
        values (now(), 'Hey Ethan, can you let ' || coalesce(nullif(split_part(case when other = 'seller' then new.seller_name else new.buyer_name end, ' ', 1), ''), 'the ' || other) || ' know that I''m here?',
          who || ' is' || coalesce(' at ' || nullif(case when other = 'seller' then new.location else new.sale_location end, ''), ' there') || ' for the ' || new.model || '.'
            || case when (case when other = 'seller' then new.seller_contact else new.buyer_contact end) <> '' then ' ' || who || ' has the number too, with the text ready to send.' else '' end,
          './hq.html?go=consoles&c=' || new.id, 'conarr:' || new.id);
    end if;
    if new.them_at is not null and new.them_at is distinct from old.them_at then
      insert into owner_reminders (remind_at, title, body, url, to_partner, ref)
        values (now(), 'Boss said: the ' || other || ' has arrived', new.model || case when new.status = 'booked' and new.location <> '' then ' at ' || new.location when new.status = 'bought' and new.sale_location <> '' then ' at ' || new.sale_location else '' end, link, new.partner_id, 'conarr:' || new.id);
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status and auth.uid() is not null and not is_owner() then
    select coalesce((select sum(case when kind = 'lent' then cents else -cents end) from loan_entries where partner_id = new.partner_id),0)
         + coalesce((select sum(commission_cents) from partner_consoles where partner_id = new.partner_id and status = 'sold'),0) into owed;
    insert into owner_reminders (remind_at, title, body, url, ref) values (now(),
      who || case new.status when 'bought' then ' bought a ' when 'sold' then ' sold a ' else ' didn''t buy the ' end || new.model,
      case new.status
        when 'bought' then 'Paid $' || round(new.paid_cents / 100.0) || '. Your commission of $' || round(new.commission_cents / 100.0) || ' is owed once it sells'
        when 'sold' then 'Sold for $' || round(new.sold_cents / 100.0) || ', your commission $' || round(new.commission_cents / 100.0) || '. ' || who || ' owes you $' || round(owed / 100.0)
        else 'Pickup closed with no purchase' end,
      './hq.html?go=consoles', tag);
  end if;
  return new;
end $$;
