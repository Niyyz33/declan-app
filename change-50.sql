-- 11 Dec inspection of Aston's parcel: 15 Pro 256 (battery 37%, screen lifting) and 15 Pro 128 (LCD damage, battery can't be read)
update partner_phones set
  battery_pct = 37, battery_unknown_part = false,
  checklist = jsonb_set(checklist, '{third_party_battery}', 'false'),
  issues = array['Broken screen','Broken back','Bad battery (below 85%)'],
  deductions = '[{"cents":7000,"label":"Broken screen"},{"cents":8000,"label":"Broken back"},{"cents":7000,"label":"Battery under 85% (37%)"}]'::jsonb,
  total_deductions_cents = 22000,
  notes = 'Inspected 11 Dec: cracked front and back, battery health 37%, screen is lifting (battery swelling).'
where id = '9d713052-0e8d-45e7-8b64-84b0a47ce4e5';
update partner_phones set
  notes = 'Inspected 11 Dec: LCD damage so the screen cannot be read; cracked front and back. Battery 77% is what Aston logged, not checked.'
where id = '5a252e7c-19bb-4272-b448-234a2df54806';
