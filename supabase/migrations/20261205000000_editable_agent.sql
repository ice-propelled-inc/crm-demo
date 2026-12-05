-- Businesses added on the desk, the shared agent harness and the version history of business data.

-- The business list of the desk. The seed sets published with the page are listed here too.
create table public.businesses (
  id                text primary key check (id ~ '^[a-z0-9_-]{1,32}$'),
  label             text not null,
  label_ru          text,
  icon              text,
  vapi_assistant_id text,
  archived          boolean not null default false,
  sort              int not null default 100,
  created_at        timestamptz not null default now()
);

insert into public.businesses (id, label, label_ru, icon, sort) values
  ('dental', 'Dental clinic', 'Стоматология', 'tooth', 1),
  ('sushi', 'Sushi restaurant', 'Суши-ресторан', 'utensils', 2),
  ('plumber', 'Plumber (1 technician)', 'Сантехник (1 мастер)', 'wrench', 3),
  ('locksmith', 'Locksmith (3 technicians)', 'Слесарь-замочник (3 мастера)', 'key', 4),
  ('autorepair', 'Car repair (4 mechanics, 2 bays)', 'Автосервис (4 механика, 2 бокса)', 'car', 5);

-- The agent harness shared by all businesses (id "default"): general rules, speech style, voice and pauses,
-- model and voice. A business overrides parts of it in business_data.config.harness. Empty = defaults in code.
create table public.agent_harness (
  id         text primary key,
  harness    jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.agent_harness (id) values ('default');

-- Every saved version of business data (business = "*": the shared harness, kept in config).
create table public.business_data_history (
  id         bigserial primary key,
  business   text not null,
  config     jsonb not null,
  schedule   jsonb,
  note       text,
  created_at timestamptz not null default now()
);
create index business_data_history_business on public.business_data_history (business, created_at desc);

alter table public.businesses enable row level security;
alter table public.agent_harness enable row level security;
alter table public.business_data_history enable row level security;

create policy "page reads businesses" on public.businesses for select to anon, authenticated using (true);
create policy "page reads harness" on public.agent_harness for select to anon, authenticated using (true);

grant select on public.businesses, public.agent_harness to anon, authenticated;
grant select, insert, update, delete on public.businesses, public.agent_harness, public.business_data_history to service_role;
grant usage, select on all sequences in schema public to service_role;

alter publication supabase_realtime add table public.businesses, public.agent_harness;
