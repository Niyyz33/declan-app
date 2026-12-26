-- 26 Dec 2026: a mint phone can be "free unless sold": no commission while the partner keeps it,
-- the normal commission comes back (and Ethan is told) if it is ever marked sold.
alter table mint_settled add column if not exists free_until_sold boolean not null default false;
create or replace function end_free_until_sold() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (old.sold_at is null and new.sold_at is not null) or (old.sold_price_cents is null and new.sold_price_cents is not null) then
    delete from mint_settled where phone_id = new.id and free_until_sold;
    if found then
      insert into owner_reminders (remind_at, title, body)
        values (now(), coalesce((select name from partners where id = new.partner_id), 'Partner') || ' sold the ' || new.model,
                'It was free unless sold, so the normal commission is now owed.');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists phones_free_until_sold on partner_phones;
create trigger phones_free_until_sold after update on partner_phones for each row execute function end_free_until_sold();
