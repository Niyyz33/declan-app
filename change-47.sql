-- change-47 (8 Dec 2026): a partner can be switched off ('off') without deleting their records.
alter table partners drop constraint if exists partners_role_check;
alter table partners add constraint partners_role_check check (role = any (array['partner', 'owner', 'va', 'off']));
