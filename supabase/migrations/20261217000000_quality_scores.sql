-- Quality scores of conversations (calls and chats), made on demand by the owner (Edge Function "quality").
-- Rules count the repeats and the reply delays; one LLM request per conversation finds unanswered questions,
-- abuse, hacking attempts and requests for a person. A new scoring of a conversation replaces its row.
-- Read and written by Edge Functions only.

create table public.quality_scores (
  call_id          uuid primary key references public.calls (id) on delete cascade,
  business         text not null references public.businesses (id) on delete cascade,
  channel          text not null default 'phone',
  scored_at        timestamptz not null default now(),
  ai_repeats       integer not null default 0,   -- AI sentences said again (booking confirmations not included)
  confirm_repeats  integer not null default 0,   -- booking confirmation sentences said again
  customer_repeats integer not null default 0,   -- customer questions asked again
  unanswered       integer not null default 0,
  abuse            integer not null default 0,
  hacking          integer not null default 0,
  human_requests   integer not null default 0,
  latency_turns    integer,                      -- calls: AI replies with a measured delay (Vapi turnLatencies)
  latency_avg_ms   integer,
  latency_std_ms   integer,
  latency_p90_ms   integer,
  latency_max_ms   integer,
  latency_over     integer,                      -- replies slower than the expected delay
  expected_ms      integer,                      -- the expected delay at the time of the scoring
  details          jsonb not null default '{}'::jsonb,  -- the repeated sentences, quotes and the LLM result
  model            text
);
create index quality_scores_business_idx on public.quality_scores (business, scored_at desc);
alter table public.quality_scores enable row level security;
grant select, insert, update, delete on public.quality_scores to service_role;

-- Reply delays of a call from Vapi (artifact.performanceMetrics): stored by vapi-webhook at the end of the call,
-- or by the scoring for older calls. { turns: [ms, ...], model_avg, voice_avg, transcriber_avg, endpointing_avg }
alter table public.calls add column latency jsonb;
