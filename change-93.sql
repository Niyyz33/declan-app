-- 29 Dec 2026: Ethan's new console commission for new pickups (consoles already bought keep the rate locked on them).
create or replace function guard_console() returns trigger language plpgsql security definer set search_path = public as $$
declare spread int; allowed text[];
begin
  if tg_op = 'UPDATE' and new.sale_at is distinct from old.sale_at then new.here_at := null; new.them_at := null; end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and not is_owner() then
    if old.status = new.status and old.status in ('booked','bought','sold') then
      -- on an open card Aston can only: say he has arrived, mark the confirmation sent, or mark a review asked
      allowed := array['here_at','commission_cents'] || case when old.status = 'booked' then array['confirm_sent_at'] else array['review_buy_at','review_sell_at'] end;
      if (to_jsonb(new) - allowed) <> (to_jsonb(old) - allowed) then raise exception 'Ask Ethan to change this one'; end if;
      if new.confirm_sent_at is distinct from old.confirm_sent_at then new.confirm_sent_at := coalesce(old.confirm_sent_at, now()); end if;
      if new.here_at is distinct from old.here_at then new.here_at := coalesce(old.here_at, now()); end if;
    elsif old.status = 'booked' and new.status in ('bought','nosale') then
      if (to_jsonb(new) - array['status','paid_cents','commission_cents','bought_at']) <> (to_jsonb(old) - array['status','paid_cents','commission_cents','bought_at']) then raise exception 'Only the price paid can be changed'; end if;
      new.bought_at := case when new.status = 'bought' then now() end;
      if new.status = 'nosale' then new.paid_cents := null; end if;
    elsif old.status = 'bought' and new.status = 'sold' then
      if (to_jsonb(new) - array['status','sold_cents','sold_at']) <> (to_jsonb(old) - array['status','sold_cents','sold_at']) then raise exception 'Only the sale price can be changed'; end if;
      if new.sold_cents is null then raise exception 'Enter what it sold for'; end if;
      new.sold_at := now();
    else
      raise exception 'Ask Ethan to change this one';
    end if;
  end if;
  -- bought: the pickup's arrival marks do not carry over to the sale
  if tg_op = 'UPDATE' and old.status = 'booked' and new.status = 'bought' then new.here_at := null; new.them_at := null; end if;
  if new.status in ('bought','sold') then
    if new.paid_cents is null then raise exception 'Enter what was paid'; end if;
    new.bought_at := coalesce(new.bought_at, now());
    -- locked at pickup: worked out again only if the price paid (or the model) is corrected
    if tg_op = 'INSERT' or new.commission_cents is null or new.paid_cents is distinct from old.paid_cents or new.model <> old.model then
      select open_cents + 15000 - new.paid_cents into spread from console_prices where model = new.model;
      new.commission_cents := case when spread >= 30000 then 13500 when spread >= 25000 then 11000 when spread >= 20000 then 8500
                                   when spread >= 15000 then 7500 when spread >= 10000 then 5000 else 3500 end;
    else
      new.commission_cents := old.commission_cents;
    end if;
  else
    new.commission_cents := null;
  end if;
  -- Ethan's own console: there is nobody to pay a commission
  if new.commission_cents is not null and exists (select 1 from partners where id = new.partner_id and role = 'owner') then new.commission_cents := 0; end if;
  return new;
end $$;
