-- 20 Dec 2026: people who ask Ethan "do you sell phones?" – saved with what they want, handed to Declan (Townsville mint phones) or kept for Ethan (Brisbane).
create table if not exists buyer_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  city text not null default 'townsville',
  wants text not null default '',
  note text not null default '',
  assigned_to uuid references partners(id),
  status text not null default 'new' check (status in ('new','texted','sold','dead')),
  created_at timestamptz not null default now(),
  texted_at timestamptz,
  closed_at timestamptz
);
alter table buyer_leads enable row level security;
drop policy if exists buyer_leads_owner on buyer_leads;
create policy buyer_leads_owner on buyer_leads for all using (is_owner()) with check (is_owner());
drop policy if exists buyer_leads_partner_read on buyer_leads;
create policy buyer_leads_partner_read on buyer_leads for select using (assigned_to = auth.uid());
drop policy if exists buyer_leads_partner_update on buyer_leads;
create policy buyer_leads_partner_update on buyer_leads for update using (assigned_to = auth.uid()) with check (assigned_to = auth.uid());
