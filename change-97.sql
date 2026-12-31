-- 31 Dec 2026: an archived partner is no longer offered in the VA app's "Booking for" list (the old account sorted first, so it was picked by default).
create or replace function public.va_partners()
 returns table(id uuid, name text, role text, city_name text, price_city text, timezone text, meet_location text, ship_phone text, default_avail_enabled boolean, default_avail_start_min integer, default_avail_end_min integer, starts_on date)
 language sql stable security definer set search_path to 'public'
as $function$
  select p.id, p.name, p.role, p.city_name, p.price_city, p.timezone, p.meet_location, p.ship_phone,
         p.default_avail_enabled, p.default_avail_start_min, p.default_avail_end_min, p.starts_on
  from partners p where is_va() and p.va_can_book and not coalesce(p.archived, false)
$function$;
