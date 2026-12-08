-- change-46 (8 Dec 2026): a partner can say "I've sent the parcel" even if the label wasn't marked as sent in the app
-- (labels are sometimes sent by text). Everything else about the guard is unchanged.
create or replace function public.guard_partner_updates()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not is_owner() then
    if tg_table_name = 'partner_phones' then
      if new.status = 'received' or old.status = 'received' then
        raise exception 'Only Ethan can do that';
      end if;
      if new.price_paid_cents <> old.price_paid_cents or new.quoted_min_cents <> old.quoted_min_cents or new.quoted_max_cents <> old.quoted_max_cents then
        if old.status <> 'bought' or new.status <> 'bought' then
          raise exception 'Only Ethan can change the price after a phone is shipped';
        end if;
        new.edited_at := now();
      end if;
    elsif tg_table_name = 'partner_batches' then
      if new.received_at is distinct from old.received_at or new.label_sent_at is distinct from old.label_sent_at
         or new.tracking_number is distinct from old.tracking_number then
        raise exception 'Only Ethan can do that';
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $function$;

-- partners' email addresses for the owner's "email them" button (owner_settings is readable by the owner only)
insert into owner_settings (key, value)
  select 'email_' || p.id, u.email from partners p join auth.users u on u.id = p.id where p.role = 'partner'
  on conflict (key) do update set value = excluded.value;
