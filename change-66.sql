-- Townsville pickups: Declan goes to the seller's place; his fee for the phone depends on the drive from him ($40 under 20 minutes, $50 otherwise)
alter table partner_meetups add column if not exists pickup boolean default false;
alter table partner_meetups add column if not exists pickup_suburb text;
alter table partner_meetups add column if not exists pickup_drive_min integer;
alter table partner_meetups add column if not exists pickup_fee_cents integer;
