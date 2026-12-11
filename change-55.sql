-- 11 Dec: 15 Pro 128 (LCD damaged, cannot get into it): battery health is unknown, so leave it out
update partner_phones set battery_pct = null,
  deductions = '[{"cents":5000,"label":"Broken screen"},{"cents":8000,"label":"Broken back"}]'::jsonb,
  total_deductions_cents = 13000,
  notes = 'Inspected 11 Dec: LCD damage so the screen cannot be read; cracked front and back. Cannot get into the phone, so battery health is unknown.'
where id = '5a252e7c-19bb-4272-b448-234a2df54806';
