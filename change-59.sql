-- 11 Dec: track every broken-phone message from alert to bought
alter table deals add column if not exists opened_at timestamptz;
alter table deals add column if not exists messaged_at timestamptz;
alter table deals add column if not exists replied_at timestamptz;
alter table deals add column if not exists booked_at timestamptz;
alter table deals add column if not exists bought_at timestamptz;
-- phones already marked messaged or bought keep their time as the best guess
update deals set messaged_at = status_at where status in ('messaged','bought') and messaged_at is null and status_at is not null;
update deals set bought_at = status_at where status = 'bought' and bought_at is null and status_at is not null;
