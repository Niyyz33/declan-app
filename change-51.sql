-- 11 Dec inspection, rest of Aston's parcel
-- iPhone 16: cracked front and back; battery health would not load, so no battery logged
update partner_phones set battery_pct = null,
  notes = 'Inspected 11 Dec: cracked front and back. Battery health would not load (stuck on loading), so no battery logged.'
where id = 'b88332bc-242f-4ba3-957e-a63f091ab54f';
-- iPhone 15 128: really Blue (logged White), cracked back, 79% battery, bad charging port Aston missed
update partner_phones set colour = 'Blue',
  checklist = jsonb_set(checklist, '{faults}', '["screen_scratched","back_broken","charging"]'::jsonb),
  issues = array['Scratched screen','Broken back','Charging port issue'],
  deductions = '[{"cents":7000,"label":"Scratched screen"},{"cents":8000,"label":"Broken back"},{"cents":5000,"label":"Charging port issue"},{"cents":7000,"label":"Battery under 85% (79%)"}]'::jsonb,
  total_deductions_cents = 27000,
  notes = 'Inspected 11 Dec: blue, cracked back, battery 79%, bad charging port (Aston missed it).'
where id = 'c9841361-3e18-49c5-ab97-70ea304c206d';
