-- change-48 (10 Dec 2026): a partner can have their own fixed map link for their usual meeting spot (used in the morning confirmation text).
alter table partners add column if not exists meet_map_url text;
