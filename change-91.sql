-- 28 Dec 2026: the price Aston is told to list at can differ from the commission basis (open + $150, unchanged).
-- Disc PS5s from eBay AU sold (19-28 Dec) and Townsville Marketplace asks.
alter table console_prices add column if not exists list_cents int;
update console_prices set list_cents = 85000 where model = 'PS5 Disc';
update console_prices set list_cents = 90000 where model = 'PS5 Slim Disc';
select model, open_cents, list_cents from console_prices where list_cents is not null;
