-- suburb centres (just the suburb, never a street address) so the drive time from Ethan's home suburb can be shown on broken-phone cards
create table if not exists suburb_cache (name text primary key, lat double precision, lng double precision, created_at timestamptz default now());
alter table suburb_cache enable row level security;
alter table deals add column if not exists drive_km numeric;
alter table deals add column if not exists drive_min integer;
insert into owner_settings(key,value) values ('home_suburb','Gordon Park') on conflict (key) do nothing;
