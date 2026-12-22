-- 22 Dec 2026: Cash for Consoles registers its own alerts.
create or replace function claim_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_app text) returns void
language sql security definer set search_path = public as $$
  insert into push_subscriptions (endpoint, p256dh, auth, user_id, app) values (p_endpoint, p_p256dh, p_auth, auth.uid(), case when p_app in ('deals', 'consoles') then p_app else 'hq' end)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, app = excluded.app, created_at = now()
$$;
revoke execute on function claim_push_subscription(text, text, text, text) from public, anon;
grant execute on function claim_push_subscription(text, text, text, text) to authenticated;
