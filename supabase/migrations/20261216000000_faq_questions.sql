-- Open questions for the FAQ: customer questions that the AI assistant did not answer (an "I don't know" reply,
-- a handoff, a repeated question). The rule scan finds them in each finished conversation (free); the owner can
-- also start an LLM scan of a period. The owner writes the answer on the desk; the answer goes to
-- knowledge_base.faq and the question becomes "answered". Read and written by Edge Functions only.

create table public.faq_questions (
  id          bigint generated always as identity primary key,
  business    text not null references public.businesses (id) on delete cascade,
  question    text not null,
  norm        text not null,                       -- lower case, letters and digits only: finds duplicates
  call_id     uuid references public.calls (id) on delete set null,  -- the last conversation with the question
  source      text not null check (source in ('rule', 'llm')),
  reason      text,                                -- no_answer | handoff | repeated | wrong
  hits        integer not null default 1,          -- number of conversations with the question
  status      text not null default 'open' check (status in ('open', 'answered')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  answered_at timestamptz,
  unique (business, norm)
);
create index faq_questions_open_idx on public.faq_questions (business, status, hits desc);
alter table public.faq_questions enable row level security;
grant select, insert, update, delete on public.faq_questions to service_role;

-- The rule scan marks each conversation it has checked.
alter table public.calls add column faq_scanned_at timestamptz;
