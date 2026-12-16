-- AI summary of a conversation, made on demand by the owner (quality function, action "summarize").
create table if not exists public.call_summaries (
  call_id uuid primary key references public.calls(id) on delete cascade,
  business text not null,
  summary text not null,
  model text,
  created_at timestamptz not null default now()
);
create index if not exists call_summaries_business_idx on public.call_summaries (business, created_at desc);
alter table public.call_summaries enable row level security;
-- New tables get no privileges automatically in this project: the Edge Functions use the service role.
grant select, insert, update, delete on public.call_summaries to service_role;
