-- 28 Dec 2026: a single console can have its own list price (Ethan: first PS5 at $870); Series X disc shows $850.
alter table partner_consoles add column if not exists list_cents int;
update console_prices set list_cents = 85000 where model = 'Xbox Series X';
