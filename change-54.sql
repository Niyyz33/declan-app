-- 11 Dec: iPhone 16 is not teal (real colour not given yet); 15 Pro 256 also has a missing SIM tray ($50 small-parts deduction)
update partner_phones set colour = null where id = 'b88332bc-242f-4ba3-957e-a63f091ab54f';
update partner_phones set
  issues = array['Broken screen','Broken back','Bad battery (below 85%)','Missing SIM tray'],
  deductions = '[{"cents":7000,"label":"Broken screen"},{"cents":8000,"label":"Broken back"},{"cents":7000,"label":"Battery under 85% (37%)"},{"cents":5000,"label":"Missing SIM tray"}]'::jsonb,
  total_deductions_cents = 27000,
  notes = 'Inspected 11 Dec: cracked front and back, battery health 37%, screen is lifting (battery swelling), SIM tray missing.'
where id = '9d713052-0e8d-45e7-8b64-84b0a47ce4e5';
