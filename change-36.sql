-- 4 Dec 2026: personal reminders for Ethan, sent to his app by the same every-minute server job (works with the Mac off). Server and owner only.
create table if not exists owner_reminders (
  id uuid primary key default gen_random_uuid(),
  remind_at timestamptz not null,
  title text not null,
  body text not null default '',
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table owner_reminders enable row level security;
drop policy if exists owner_reminders_owner on owner_reminders;
create policy owner_reminders_owner on owner_reminders for all using (is_owner()) with check (is_owner());
