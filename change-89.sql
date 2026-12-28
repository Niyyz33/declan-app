-- 28 Dec 2026: Aston's console screens. The listing's cover photo stays on the booking, and a trade-in value for old iPhones.
alter table partner_consoles add column if not exists photo_url text;

insert into storage.buckets (id, name, public) values ('console-photos', 'console-photos', true) on conflict (id) do nothing;
drop policy if exists console_photos_owner_add on storage.objects;
create policy console_photos_owner_add on storage.objects for insert to authenticated with check (bucket_id = 'console-photos' and is_owner());

-- Trade-in value = what the phone sells for less the $120 Townsville profit, to the nearest $10 down. Sell prices stay owner only.
create or replace function trade_values() returns table (model text, storage_gb int, value_cents int)
language sql security definer set search_path = public stable as $$
  select e.model::text, e.storage_gb::int, (greatest(0, e.ff_price_cents - 12000) / 1000 * 1000)::int
  from expected_prices e
  where e.model like 'iPhone%' and (is_owner() or exists (select 1 from partners p where p.id = auth.uid() and p.consoles))
  order by 1, 2
$$;
revoke all on function trade_values() from public, anon;
grant execute on function trade_values() to authenticated;
