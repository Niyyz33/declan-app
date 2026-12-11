-- deals: only worth-it broken phones buzz. hot is decided when the deal arrives (rule in deals-rule.js, copied into the function); new columns from the scraper.
alter table deals add column if not exists hot boolean not null default false;
alter table deals add column if not exists suggested_offer numeric;
alter table deals add column if not exists description text;
alter table deals add column if not exists listed_text text;
alter table deals add column if not exists seller_url text;
-- backfill with the same rule: damaged, Brisbane/Townsville, iPhone 12 or newer, a known Eric/Ben value, asking at most 1.6x that value, not locked/unclear
update deals set hot = coalesce((
  kind = 'damaged' and city in ('Brisbane','Townsville')
  and model ~ '^iPhone (1[2-9]|Air)( |$)'
  and asking >= 50 and coalesce(eric_price, ben_price) > 0
  and asking <= 1.6 * coalesce(eric_price, ben_price)
  and faults::text !~* 'activation|icloud'
  and not (faults::text ~* '^\["(unclear|minor cosmetic)[^"]*"\]$')
), false);
