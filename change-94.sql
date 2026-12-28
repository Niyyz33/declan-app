-- 29 Dec 2026: Aston (VA role) may read the console guides switch, or the Guides button never shows for him.
do $$
declare p text;
begin
  select policyname into p from pg_policies where tablename = 'app_settings' and qual like '%is_va%';
  execute format($q$alter policy %I on app_settings using (auth.uid() is not null and (not is_va() or key = any (array['ethan_phone','review_url','console_guides'])))$q$, p);
end $$;
