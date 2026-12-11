alter table deals add column if not exists buzzed_at timestamptz;
alter table deals add column if not exists buzz_pending boolean default false;
alter table deals add column if not exists suburb text;
