-- 15 Dec 2026: Declan prefers ONE payment when each parcel arrives (not half on posting + half on arrival). Per-partner switch; other partners keep half/half.
-- Only the owner can change partners (policy partners_owner_update).
alter table partners add column if not exists pay_on_arrival boolean not null default false;
update partners set pay_on_arrival = true where id = 'b941c951-7ee6-4677-aad8-cee2bd0999ae';
