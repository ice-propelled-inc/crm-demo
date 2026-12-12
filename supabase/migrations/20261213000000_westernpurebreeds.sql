-- The French Bulldog breeder (seed set docs/crm-demo-local/businesses/westernpurebreeds) in the business list.
-- The Vapi assistant is created at the first save or "Reset data" of the business on the desk.
insert into public.businesses (id, label, label_ru, icon, sort) values
  ('westernpurebreeds', 'French Bulldog breeder (Western Pure Breeds)', 'Заводчик французских бульдогов (Western Pure Breeds)', 'dog', 6)
on conflict (id) do nothing;
