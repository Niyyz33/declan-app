-- 11 Dec: both iPhone 12s reset (iCloud login obtained). White 12: only cracked back + exposed lens (+77% battery). Black 12 64: won't turn on, cracked front only.
update partner_phones set
  checklist = jsonb_set(jsonb_set(checklist, '{faults}', '["back_broken"]'::jsonb), '{lenses_exposed}', '1'::jsonb),
  issues = array['Broken back','Camera lens exposed','Bad battery (below 85%)'],
  deductions = '[{"cents":5000,"label":"Broken back"},{"cents":5000,"label":"Camera exposed (lens gone) x1"},{"cents":5000,"label":"Battery under 85% (77%)"}]'::jsonb,
  total_deductions_cents = 15000,
  notes = 'Inspected 11 Dec: white, cracked back, camera lens exposed, battery 77%. iCloud lock removed and phone reset 11 Dec.'
where model = 'iPhone 12' and storage_gb = 128 and partner_id = '518391c5-890a-4f02-abc4-636a876d2023';
update partner_phones set battery_pct = null,
  checklist = jsonb_set(checklist, '{faults}', '["screen_broken"]'::jsonb),
  issues = array['Does not turn on','Broken screen'],
  deductions = '[{"cents":5000,"label":"Broken screen"}]'::jsonb,
  total_deductions_cents = 5000,
  notes = 'Inspected 11 Dec: black, will not turn on, cracked front only. iCloud lock removed and phone reset 11 Dec.'
where model = 'iPhone 12' and storage_gb = 64 and partner_id = '518391c5-890a-4f02-abc4-636a876d2023';
