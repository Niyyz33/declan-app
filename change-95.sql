-- 29 Dec 2026 (Declan call): day-before message, and the partner can lock a new time while the seller is on the phone.
alter table partner_meetups add column if not exists day_before_reminded_at timestamptz;
alter table partner_meetups add column if not exists day_before_sent_at timestamptz;

create or replace function guard_meetup_updates() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- if a screen that doesn't know about several phones changes the model or quote, the old per-phone list no longer applies
  if new.phones is not distinct from old.phones and (new.model is distinct from old.model or new.quoted_min_cents <> old.quoted_min_cents or new.quoted_max_cents <> old.quoted_max_cents) then
    new.phones := null;
  end if;
  -- the partner restrictions apply to signed-in people only. The server (auth.uid() is null) must always be able to record
  -- that an alert was sent, or the same alert goes out again every minute. Signed-out visitors are already stopped by row security.
  -- c4p.partner_move is set only inside partner_move_meetup(), which checks who is asking and changes nothing but the time.
  if auth.uid() is not null and not is_owner() and not va_scope(new.partner_id) and coalesce(current_setting('c4p.partner_move', true), '') <> '1' then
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
  -- any new time counts as a rebooking, whatever the meetup was marked before (booked, no show, cancelled)
  if new.starts_at is distinct from old.starts_at then
    new.reminded_at := null; new.outcome_reminded_at := null; new.outcome_alerted_at := null;
    -- the day-before, morning-of and 1-hour messages to the seller have to be done again for the new time
    new.day_before_reminded_at := null; new.day_before_sent_at := null;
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

create or replace function partner_move_meetup(p_id uuid, p_starts timestamptz) returns void language plpgsql security definer set search_path = public as $$
declare m partner_meetups; p partners; tz text;
begin
  select * into m from partner_meetups where id = p_id and partner_id = auth.uid() and coalesce(kind, 'buy') <> 'sell' and status in ('booked', 'no_show') for update;
  if not found then raise exception 'That meetup can''t be moved. Tell Ethan.'; end if;
  if p_starts is null or p_starts <= now() or p_starts > now() + interval '60 days' then raise exception 'Pick a time that is still to come'; end if;
  select * into p from partners where id = auth.uid();
  tz := coalesce(p.timezone, 'Australia/Brisbane');
  perform set_config('c4p.partner_move', '1', true);
  update partner_meetups set starts_at = p_starts, status = 'booked' where id = p_id;
  -- it was the partner's own change, so no "your meetup moved" alert back to them
  update partner_meetups set change_alerted_at = now() where id = p_id and change_at is not null;
  perform set_config('c4p.partner_move', '', true);
  insert into owner_reminders (remind_at, title, body, url) values (now(),
    split_part(p.name, ' ', 1) || ' moved a meetup',
    m.seller_name || ' (' || m.model || ') is now ' || to_char(p_starts at time zone tz, 'Dy FMDD Mon, FMHH12:MIam') || '. It was ' || to_char(m.starts_at at time zone tz, 'Dy FMDD Mon, FMHH12:MIam') || '.',
    './hq.html?go=omeetups');
end $$;
revoke all on function partner_move_meetup(uuid, timestamptz) from public, anon;
grant execute on function partner_move_meetup(uuid, timestamptz) to authenticated;
