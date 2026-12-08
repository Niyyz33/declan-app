-- change-45 (8 Dec 2026): add the iPhone 12 mini and 13 mini to the model list.
begin;
update partner_models set sort_order = sort_order * 2;
insert into partner_models (name, storage_tiers, colours, sort_order)
  select name || ' mini', storage_tiers, colours, sort_order + 1 from partner_models where name in ('iPhone 12', 'iPhone 13')
  on conflict (name) do nothing;
insert into partner_deductions (model, fault, deduction_cents)
  select model || ' mini', fault, deduction_cents from partner_deductions d where model in ('iPhone 12', 'iPhone 13')
  and not exists (select 1 from partner_deductions x where x.model = d.model || ' mini' and x.fault = d.fault);
commit;
