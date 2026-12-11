-- 11 Dec: 15 Pro 256 (the one we can get into): battery is expanding (swollen), listed as that fault instead of "bad battery"
update partner_phones set
  issues = array['Broken screen','Broken back','Expanding battery','Missing SIM tray'],
  deductions = '[{"cents":7000,"label":"Broken screen"},{"cents":8000,"label":"Broken back"},{"cents":7000,"label":"Expanding battery (37%)"},{"cents":5000,"label":"Missing SIM tray"}]'::jsonb
where id = '9d713052-0e8d-45e7-8b64-84b0a47ce4e5';
