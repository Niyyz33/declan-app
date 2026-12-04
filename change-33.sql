-- 4 Dec 2026: damaged phones Ethan is physically holding. (1) receive_by_hand: partner handed phones over in person.
-- (2) partner_phone_pushes: which received damaged phones have been copied into Ethan's Cash4Phones app inventory (server only writes).
create table if not exists partner_phone_pushes (
  phone_id uuid primary key references partner_phones(id) on delete cascade,
  pushed_at timestamptz not null default now()
);
alter table partner_phone_pushes enable row level security;
drop policy if exists pushes_owner_read on partner_phone_pushes;
create policy pushes_owner_read on partner_phone_pushes for select using (is_owner());

create or replace function receive_by_hand(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare pid uuid; bid uuid; n int; total int := 0;
begin
  if not is_owner() then raise exception 'Only Ethan can do that'; end if;
  for pid in select distinct partner_id from partner_phones where id = any(p_ids) and type = 'damaged' and status = 'bought' and batch_id is null loop
    bid := gen_random_uuid();
    insert into partner_batches (id, partner_id, tracking_number, shipped_at, label_sent_at, posted_at, received_at)
      values (bid, pid, 'Handed over in person', now(), now(), now(), now());
    update partner_phones set batch_id = bid, status = 'received'
      where id = any(p_ids) and partner_id = pid and type = 'damaged' and status = 'bought' and batch_id is null;
    get diagnostics n = row_count; total := total + n;
  end loop;
  return total;
end $$;
revoke execute on function receive_by_hand(uuid[]) from public, anon;
grant execute on function receive_by_hand(uuid[]) to authenticated;
