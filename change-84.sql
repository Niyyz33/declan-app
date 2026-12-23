-- 23 Dec 2026: Aston can mark that he asked for a Google review (after buying and after selling).
alter table partner_consoles add column if not exists review_buy_at timestamptz;
alter table partner_consoles add column if not exists review_sell_at timestamptz;
create or replace function guard_console() returns trigger language plpgsql security definer set search_path = public as $$
declare spread int;
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not is_owner() then
    if old.status = 'booked' and new.status = 'booked' then
      if (to_jsonb(new) - array['confirm_sent_at','commission_cents']) <> (to_jsonb(old) - array['confirm_sent_at','commission_cents']) then raise exception 'Ask Ethan to change this one'; end if;
      new.confirm_sent_at := coalesce(old.confirm_sent_at, now());
    elsif old.status = 'booked' and new.status in ('bought','nosale') then
      if (to_jsonb(new) - array['status','paid_cents','commission_cents','bought_at']) <> (to_jsonb(old) - array['status','paid_cents','commission_cents','bought_at']) then raise exception 'Only the price paid can be changed'; end if;
      new.bought_at := case when new.status = 'bought' then now() end;
      if new.status = 'nosale' then new.paid_cents := null; end if;
    elsif old.status = 'bought' and new.status = 'sold' then
      if (to_jsonb(new) - array['status','sold_cents','sold_at']) <> (to_jsonb(old) - array['status','sold_cents','sold_at']) then raise exception 'Only the sale price can be changed'; end if;
      if new.sold_cents is null then raise exception 'Enter what it sold for'; end if;
      new.sold_at := now();
    elsif old.status = new.status and old.status in ('bought','sold') then
      if (to_jsonb(new) - array['review_buy_at','review_sell_at','commission_cents']) <> (to_jsonb(old) - array['review_buy_at','review_sell_at','commission_cents']) then raise exception 'Ask Ethan to change this one'; end if;
    else
      raise exception 'Ask Ethan to change this one';
    end if;
  end if;
  if new.status in ('bought','sold') then
    if new.paid_cents is null then raise exception 'Enter what was paid'; end if;
    new.bought_at := coalesce(new.bought_at, now());
    -- locked at pickup: worked out again only if the price paid (or the model) is corrected
    if tg_op = 'INSERT' or new.commission_cents is null or new.paid_cents is distinct from old.paid_cents or new.model <> old.model then
      select open_cents + 15000 - new.paid_cents into spread from console_prices where model = new.model;
      new.commission_cents := case when spread >= 30000 then 12500 when spread >= 25000 then 10000 when spread >= 20000 then 7500
                                   when spread >= 15000 then 5500 when spread >= 10000 then 4500 else 3000 end;
    else
      new.commission_cents := old.commission_cents;
    end if;
  else
    new.commission_cents := null;
  end if;
  return new;
end $$;
