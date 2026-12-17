-- 17 Dec 2026: live deals in HQ. Realtime lets an open app show a new deal the second it is stored; buzz_failed marks a deal whose buzz reached no phone.
alter table deals add column if not exists buzz_failed boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'deals') then
    alter publication supabase_realtime add table deals;
  end if;
end $$;
