-- 30 Nov 2026: seller reminders. A same-day morning message (with the meetup spot) and the 1-hour message, one tap each in the app.
-- morning_reminded_at = the app has pinged the partner to send it; morning_sent_at / hour_sent_at = the partner tapped the message button.
alter table partner_meetups add column if not exists morning_reminded_at timestamptz;
alter table partner_meetups add column if not exists morning_sent_at timestamptz;
alter table partner_meetups add column if not exists hour_sent_at timestamptz;

create or replace function guard_meetup_updates() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() and not va_scope(new.partner_id) then
    if new.partner_id is distinct from old.partner_id or new.seller_name is distinct from old.seller_name or new.model is distinct from old.model
       or new.issues is distinct from old.issues or new.quoted_min_cents <> old.quoted_min_cents or new.quoted_max_cents <> old.quoted_max_cents
       or new.starts_at is distinct from old.starts_at or new.location is distinct from old.location or new.notes is distinct from old.notes then
      raise exception 'Only Ethan can change meetup details';
    end if;
    if new.status = 'cancelled' or old.status = 'cancelled' then
      raise exception 'Only Ethan can do that';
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
end $$;

