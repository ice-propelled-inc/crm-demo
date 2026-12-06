-- Tool calls of the AI assistant (voice and chat): name, arguments and result, for the transcript export.
-- Written and read by Edge Functions with the service role only (no read policy for the page).

create table public.call_tools (
  id         bigint generated always as identity primary key,
  call_id    uuid not null references public.calls (id) on delete cascade,
  name       text not null,
  args       jsonb not null default '{}'::jsonb,
  result     jsonb,
  created_at timestamptz not null default now()
);
create index call_tools_call_idx on public.call_tools (call_id, created_at);
alter table public.call_tools enable row level security;
