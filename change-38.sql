-- 4 Dec 2026: Ethan-only pages (content lives here, never in the public app code) and a second, owner-only AI knowledge row.
-- The content itself is loaded separately and is not stored in this repo.
create table if not exists owner_content (key text primary key, data jsonb not null, updated_at timestamptz not null default now());
alter table owner_content enable row level security;
drop policy if exists owner_content_owner on owner_content;
create policy owner_content_owner on owner_content for all using (is_owner()) with check (is_owner());
alter table ai_knowledge drop constraint if exists ai_knowledge_id_check;
alter table ai_knowledge add constraint ai_knowledge_id_check check (id in (1, 2));
