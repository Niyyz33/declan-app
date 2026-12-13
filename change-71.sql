-- 13 Dec 2026: where a purchase came from. 'lead' = someone messaged the business; 'marketplace' = Ethan is buying a Marketplace listing as himself
-- (so his texts say "Ethan from Marketplace", not the business).
alter table partner_meetups add column if not exists via text not null default 'lead';
alter table partner_meetups drop constraint if exists partner_meetups_via_check;
alter table partner_meetups add constraint partner_meetups_via_check check (via in ('lead', 'marketplace'));
