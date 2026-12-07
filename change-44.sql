-- A partner can have a start date: before it they show as "Starts ..." and have no bookable times (Will, Perth, 5 Jan 2027).
alter table partners add column if not exists starts_on date;
drop function if exists public.va_partners();
create function public.va_partners()
returns table(id uuid, name text, role text, city_name text, price_city text, timezone text, meet_location text, ship_phone text, default_avail_enabled boolean, default_avail_start_min integer, default_avail_end_min integer, starts_on date)
language sql stable security definer set search_path to 'public'
as $$
  select p.id, p.name, p.role, p.city_name, p.price_city, p.timezone, p.meet_location, p.ship_phone,
         p.default_avail_enabled, p.default_avail_start_min, p.default_avail_end_min, p.starts_on
  from partners p where is_va() and p.va_can_book
$$;
