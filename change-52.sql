-- 11 Dec inspection: iPhone 13 128 from Aston's parcel. Screen is heavily scratched (not broken), colour Black, exposed lens added
update partner_phones set colour = 'Black',
  checklist = jsonb_set(jsonb_set(checklist, '{faults}', '["screen_scratched","back_broken","frame"]'::jsonb), '{lenses_exposed}', '1'::jsonb),
  issues = array['Scratched screen','Broken back','Frame chips / scratches / bent','Camera lens exposed'],
  deductions = '[{"cents":5000,"label":"Scratched screen"},{"cents":5000,"label":"Broken back"},{"cents":8000,"label":"Frame chips / scratches / bent"},{"cents":5000,"label":"Camera exposed (lens gone) x1"},{"cents":5000,"label":"Battery under 85% (83%)"}]'::jsonb,
  total_deductions_cents = 28000,
  notes = 'Inspected 11 Dec: black, cracked back, heavily scratched front, scratched frame, exposed camera lens, battery 83%.'
where model = 'iPhone 13' and partner_id = '518391c5-890a-4f02-abc4-636a876d2023' and storage_gb = 128;
