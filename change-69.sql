-- 13 Dec 2026: sales. A meetup can now be a SALE (kind 'sell'): a buyer collects a phone from Ethan or from a partner.
-- Partners can book, change and cancel their own sales; everything else about partner meetups stays as it was.
alter table partner_meetups add column if not exists kind text not null default 'buy';
alter table partner_meetups drop constraint if exists partner_meetups_kind_check;
alter table partner_meetups add constraint partner_meetups_kind_check check (kind in ('buy', 'sell'));

drop policy if exists meetups_owner_insert on partner_meetups;
create policy meetups_owner_insert on partner_meetups for insert
  with check (is_owner() or va_scope(partner_id) or (kind = 'sell' and partner_id = auth.uid()));
drop policy if exists meetups_owner_delete on partner_meetups;
create policy meetups_owner_delete on partner_meetups for delete
  using (is_owner() or va_scope(partner_id) or (kind = 'sell' and partner_id = auth.uid() and status = 'booked'));

create or replace function public.guard_meetup_updates()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- if a screen that doesn't know about several phones changes the model or quote, the old per-phone list no longer applies
  if new.phones is not distinct from old.phones and (new.model is distinct from old.model or new.quoted_min_cents <> old.quoted_min_cents or new.quoted_max_cents <> old.quoted_max_cents) then
    new.phones := null;
  end if;
  -- the partner restrictions apply to signed-in people only. The server (auth.uid() is null) must always be able to record
  -- that an alert was sent, or the same alert goes out again every minute. Signed-out visitors are already stopped by row security.
  if auth.uid() is not null and not is_owner() and not va_scope(new.partner_id) then
    if new.partner_id is distinct from old.partner_id or new.kind is distinct from old.kind then
      raise exception 'Only Ethan can change meetup details';
    end if;
    -- a partner's own SALE can be changed and cancelled by the partner; a purchase booked by Ethan cannot
    if old.kind <> 'sell' then
      if new.seller_name is distinct from old.seller_name or new.model is distinct from old.model
         or new.issues is distinct from old.issues or new.quoted_min_cents <> old.quoted_min_cents or new.quoted_max_cents <> old.quoted_max_cents
         or new.starts_at is distinct from old.starts_at or new.location is distinct from old.location or new.notes is distinct from old.notes
         or new.phones is distinct from old.phones then
        raise exception 'Only Ethan can change meetup details';
      end if;
      if new.status = 'cancelled' or old.status = 'cancelled' then
        raise exception 'Only Ethan can do that';
      end if;
    end if;
  end if;
  if old.status = 'booked' and new.status = 'booked' and new.starts_at is distinct from old.starts_at then
    new.reminded_at := null; new.outcome_reminded_at := null; new.outcome_alerted_at := null;
    -- the morning-of and 1-hour messages to the seller have to be done again for the new time
    new.morning_reminded_at := null; new.morning_sent_at := null; new.hour_sent_at := null;
    -- a new time answers the seller's request to reschedule
    new.reschedule_requested_at := null; new.reschedule_alerted_at := null;
  end if;
  if new.status <> 'booked' then new.reschedule_requested_at := null; end if;
  -- a fresh request (or a changed note) must alert Ethan and Aston again
  if new.reschedule_requested_at is not null and (old.reschedule_requested_at is distinct from new.reschedule_requested_at or old.reschedule_note is distinct from new.reschedule_note) then
    new.reschedule_alerted_at := null;
  end if;
  if old.notified_new_at is not null and old.status = 'booked'
     and ((new.status = 'booked' and (new.starts_at is distinct from old.starts_at or new.location is distinct from old.location)) or new.status = 'cancelled') then
    if old.change_at is null or old.change_alerted_at is not null then
      new.moved_from_at := old.starts_at; new.moved_from_location := old.location;
    end if;
    new.change_kind := case when new.status = 'cancelled' then 'cancelled' else 'moved' end;
    new.change_at := now(); new.change_alerted_at := null;
  end if;
  new.updated_at := now();
  return new;
end $function$;
