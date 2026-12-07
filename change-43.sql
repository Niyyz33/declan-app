-- 7 Dec 2026: "funded" partners (Aston, Sydney, temporary): Ethan supplies the cash, every phone he buys (mint or damaged) is Ethan's
-- and ships to Ethan, and Aston earns a flat fee per phone. No commission bands, no reimbursing the phone price.
alter table partners add column if not exists funded boolean not null default false;
alter table partners add column if not exists funded_fee_cents int not null default 3000;
create table if not exists partner_funds (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners(id),
  kind text not null check (kind in ('sent','returned','fee_paid')),
  cents int not null check (cents > 0),
  note text,
  at timestamptz not null default now()
);
alter table partner_funds enable row level security;
drop policy if exists partner_funds_owner on partner_funds;
create policy partner_funds_owner on partner_funds for all using (is_owner()) with check (is_owner());
update partners set funded = true where name = 'Aston (Sydney)' and role = 'partner';
insert into partner_funds (partner_id, kind, cents, note)
  select id, 'sent', 300000, 'Float sent 7 Dec 2026' from partners where name = 'Aston (Sydney)' and role = 'partner'
  and not exists (select 1 from partner_funds f where f.partner_id = partners.id);
