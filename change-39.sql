-- 4 Dec 2026: a one-off reminder can go to a partner instead of Ethan (to_partner). Sent at most once, to their newest phone sign-up only.
alter table owner_reminders add column if not exists to_partner uuid references partners(id);
