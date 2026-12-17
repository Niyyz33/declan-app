-- 17 Dec 2026: Ethan finished with Aston (Sydney): hide him from the owner's screens. Nothing is deleted.
alter table partners add column if not exists archived boolean not null default false;
update partners set archived = true where id = '518391c5-890a-4f02-abc4-636a876d2023';
