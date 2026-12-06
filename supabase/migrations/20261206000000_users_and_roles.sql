-- Users of the desk (OAuth sign-in through Supabase Auth), their roles per business, the platform
-- administrators and the switch "outsiders can read the data" (platform_settings.public_read).
--   owner   one per business: AI settings, business data, users, and everything an admin does
--   admin   the daily work: conversations, bookings, tasks, call-backs
--   platform administrator (platform_admins): creates businesses, sets owners, the shared harness, the switch

create table public.business_users (
  business   text not null references public.businesses (id) on delete cascade,
  email      text not null check (email = lower(email) and email like '%@%'),
  role       text not null check (role in ('owner', 'admin')),
  created_at timestamptz not null default now(),
  primary key (business, email)
);
-- One owner per business.
create unique index business_users_one_owner on public.business_users (business) where role = 'owner';
create index business_users_email on public.business_users (email);

-- Filled by the admin function from the SUPERADMIN_EMAILS secret when such a user signs in.
create table public.platform_admins (
  email      text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

-- One row. public_read = true: anyone with the desk address reads the data (the demo as before);
-- false: only the users of a business and the platform administrators.
create table public.platform_settings (
  id          int primary key default 1 check (id = 1),
  public_read boolean not null default true,
  updated_at  timestamptz not null default now()
);
insert into public.platform_settings (id) values (1);

/* ---------- who may read ---------- */

create function public.auth_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select auth_email() <> '' and exists (select 1 from platform_admins where email = auth_email())
$$;

create function public.public_read() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public_read from platform_settings where id = 1), true)
$$;

create function public.business_role(b text) returns text
language sql stable security definer set search_path = public as $$
  select role from business_users where business = b and email = auth_email() and auth_email() <> ''
$$;

create function public.can_read(b text) returns boolean
language sql stable security definer set search_path = public as $$
  select public_read() or is_platform_admin() or business_role(b) is not null
$$;

create function public.can_read_call(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_read((select business from calls where id = c))
$$;

grant execute on function public.auth_email(), public.is_platform_admin(), public.public_read(),
  public.business_role(text), public.can_read(text), public.can_read_call(uuid) to anon, authenticated;

drop policy "page reads calls" on public.calls;
drop policy "page reads messages" on public.call_messages;
drop policy "page reads call state" on public.call_state;
drop policy "page reads appointments" on public.appointments;
drop policy "page updates appointment status" on public.appointments;
drop policy "page reads settings" on public.business_settings;
drop policy "page reads business data" on public.business_data;
drop policy "page reads tasks" on public.tasks;
drop policy "page reads notifications" on public.notifications;
drop policy "page reads businesses" on public.businesses;
drop policy "page reads harness" on public.agent_harness;

create policy "readers of the business" on public.calls for select to anon, authenticated using (can_read(business));
create policy "readers of the business" on public.call_messages for select to anon, authenticated using (can_read_call(call_id));
create policy "readers of the business" on public.call_state for select to anon, authenticated using (can_read_call(call_id));
create policy "readers of the business" on public.appointments for select to anon, authenticated using (can_read(business));
create policy "readers change the status" on public.appointments for update to anon, authenticated
  using (can_read(business)) with check (can_read(business));
create policy "readers of the business" on public.business_settings for select to anon, authenticated using (can_read(business));
create policy "readers of the business" on public.business_data for select to anon, authenticated using (can_read(business));
create policy "readers of the business" on public.tasks for select to anon, authenticated using (can_read(business));
create policy "readers of the business" on public.notifications for select to anon, authenticated using (can_read(business));
create policy "readers of the business" on public.businesses for select to anon, authenticated using (can_read(id));
create policy "readers of a business" on public.agent_harness for select to anon, authenticated
  using (public_read() or is_platform_admin() or exists (select 1 from business_users where email = auth_email()));

alter table public.business_users enable row level security;
alter table public.platform_admins enable row level security;
alter table public.platform_settings enable row level security;
create policy "users of the business" on public.business_users for select to authenticated
  using (is_platform_admin() or business_role(business) is not null);
create policy "own row" on public.platform_admins for select to authenticated using (email = auth_email());
create policy "everyone" on public.platform_settings for select to anon, authenticated using (true);

grant select on public.business_users, public.platform_admins, public.platform_settings to anon, authenticated;
grant select, insert, update, delete on public.business_users, public.platform_admins, public.platform_settings to service_role;

/* ---------- the customer's own conversation (caller and chat pages, no sign-in) ---------- */

-- The call id is the key: the page knows only its own conversation.
create function public.visitor_call(c uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'call', (select jsonb_build_object('id', id, 'status', status, 'mode', mode, 'channel', channel, 'ended_at', ended_at)
             from calls where id = c),
    'messages', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from call_messages m where m.call_id = c), '[]'),
    'state', (select to_jsonb(s) from call_state s where s.call_id = c))
$$;
grant execute on function public.visitor_call(uuid) to anon, authenticated;

-- Changes of a conversation go to the public Realtime Broadcast topic "call:<id>", whatever the read switch is.
create function public.broadcast_call() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'calls' then
    perform realtime.send(jsonb_build_object('id', new.id, 'status', new.status, 'mode', new.mode,
      'channel', new.channel, 'ended_at', new.ended_at), 'call', 'call:' || new.id, false);
  elsif tg_table_name = 'call_messages' then
    perform realtime.send(to_jsonb(new), 'message', 'call:' || new.call_id, false);
  else
    perform realtime.send(to_jsonb(new), 'state', 'call:' || new.call_id, false);
  end if;
  return new;
end $$;

create trigger broadcast_call after update on public.calls for each row execute function public.broadcast_call();
create trigger broadcast_call after insert on public.call_messages for each row execute function public.broadcast_call();
create trigger broadcast_call after insert or update on public.call_state for each row execute function public.broadcast_call();

alter publication supabase_realtime add table public.business_users, public.platform_settings;
