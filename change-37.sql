-- 4 Dec 2026: partners can switch a phone between mint and damaged in Edit, but not once its commission has been paid.
create or replace function guard_phone_type() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_owner() and new.type is distinct from old.type
     and (exists (select 1 from mint_settled where phone_id = old.id) or old.batch_id is not null) then
    raise exception 'Ask Ethan to change this one';
  end if;
  return new;
end $$;
drop trigger if exists phones_type_guard on partner_phones;
create trigger phones_type_guard before update on partner_phones for each row execute function guard_phone_type();

-- Aston's iPhone 12 does not turn on (he asked via Ethan to make it damaged)
update partner_phones set type = 'damaged', issues = array_append(coalesce(issues, '{}'), 'Does not turn on'), edited_at = now()
where id = '3e69a770-4d62-4c81-a16e-80f2e5c53443' and type = 'mint';
