drop policy if exists meetups_owner_delete on partner_meetups; create policy meetups_owner_delete on partner_meetups for delete using (is_owner() or va_scope(partner_id));
