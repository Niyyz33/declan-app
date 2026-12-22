-- 22 Dec 2026: Ethan's budget model. Commission is owed once a console sells.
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
         + coalesce((select sum(commission_cents) from partner_consoles where partner_id = new.partner_id and status = 'sold'),0) into owed;
    insert into owner_reminders (remind_at, title, body, url, ref) values (now(),
      who || case new.status when 'bought' then ' bought a ' when 'sold' then ' sold a ' else ' didn''t buy the ' end || new.model,
      case new.status
        when 'bought' then 'Paid $' || round(new.paid_cents / 100.0) || '. Your commission of $' || round(new.commission_cents / 100.0) || ' is owed once it sells'
        when 'sold' then 'Sold for $' || round(new.sold_cents / 100.0) || ', your commission $' || round(new.commission_cents / 100.0) || '. ' || who || ' owes you $' || round(owed / 100.0)
        else 'Pickup closed with no purchase' end,
      './?go=consoles', tag);
  end if;
  return new;
end $$;
