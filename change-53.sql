-- 11 Dec inspection: iPhone 12 128 white (iCloud-locked, no passcode): battery 77%, cracked back, camera lens exposed
update partner_phones set
  battery_pct = 77,
  checklist = jsonb_set(checklist, '{lenses_exposed}', '1'::jsonb),
  issues = array['Scratched screen','Broken back','Camera lens exposed'],
  deductions = '[{"cents":5000,"label":"Scratched screen"},{"cents":5000,"label":"Broken back"},{"cents":5000,"label":"Camera exposed (lens gone) x1"},{"cents":5000,"label":"Battery under 85% (77%)"}]'::jsonb,
  total_deductions_cents = 20000,
  notes = 'Inspected 11 Dec: white, cracked back, camera lens exposed, battery 77%. Still signed in to seller''s Apple account (no passcode); asked seller to remove it.'
where model = 'iPhone 12' and storage_gb = 128 and partner_id = '518391c5-890a-4f02-abc4-636a876d2023';
