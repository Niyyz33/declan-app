-- 19 Dec 2026: the Deals app is its own home-screen app. Each phone registration says which app it belongs to ('hq' or 'deals'),
-- so deal alerts can go only to the Deals app and meetup/parcel alerts only to HQ.
alter table push_subscriptions add column if not exists app text not null default 'hq';
create or replace function claim_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_app text) returns void
language sql security definer set search_path = public as $$
  insert into push_subscriptions (endpoint, p256dh, auth, user_id, app) values (p_endpoint, p_p256dh, p_auth, auth.uid(), case when p_app = 'deals' then 'deals' else 'hq' end)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, app = excluded.app, created_at = now()
$$;
revoke execute on function claim_push_subscription(text, text, text, text) from public, anon;
grant execute on function claim_push_subscription(text, text, text, text) to authenticated;
