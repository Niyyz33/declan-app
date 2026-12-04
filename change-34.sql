-- 4 Dec 2026. (1) "Over limit" means paid more than the TOP OF THE QUOTE. Deductions are a guide, not a firm price.
alter table partner_phones drop column if exists over_limit;
alter table partner_phones add column over_limit boolean generated always as (price_paid_cents > quoted_max_cents) stored;
-- (2) which mint phones' commission has already been paid (owner only; a partner can never see or change it)
create table if not exists mint_settled (
  phone_id uuid primary key references partner_phones(id) on delete cascade,
  fee_cents int not null,
  settled_at timestamptz not null default now()
);
alter table mint_settled enable row level security;
drop policy if exists mint_settled_owner on mint_settled;
create policy mint_settled_owner on mint_settled for all using (is_owner()) with check (is_owner());
