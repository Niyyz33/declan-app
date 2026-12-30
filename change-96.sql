-- Changing only the buyer's meeting place now re-sends the alert and reminders (30 Dec 2026).
CREATE OR REPLACE FUNCTION public.console_alerts()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    if tg_op = 'UPDATE' and (new.sale_at is distinct from old.sale_at or new.sale_location is distinct from old.sale_location) then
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
    if new.sale_at is distinct from old.sale_at or new.sale_location is distinct from old.sale_location or (new.status is distinct from old.status and new.status = 'sold') then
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
end $function$;
