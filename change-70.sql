-- 13 Dec 2026: a sale Ethan books for himself can be linked to the exact phone in his native app's stock.
-- When he taps Sold in HQ, the server marks that phone sold in his app (and says so in a push).
alter table partner_meetups add column if not exists stock_item_id text;
alter table partner_meetups add column if not exists stock_synced_at timestamptz;
alter table partner_meetups add column if not exists stock_note text;
