-- Feature toggles of the desk sign-in (platform_settings) and the 2FA flag of each user account.
--   oauth_required = false (default): PIN mode. Users do not sign in. All persons can read, and changes need ADMIN_PIN.
--   oauth_required = true: users sign in with OAuth. The roles in business_users apply.
--   mfa_enabled = true: a user with user_accounts.mfa_required = true must also use an authenticator app (TOTP).
--     Supabase marks such a session aal2. A session without it gets no rights.

alter table public.platform_settings
  add column oauth_required boolean not null default false,
  add column mfa_enabled    boolean not null default false;

create table public.user_accounts (
  email        text primary key check (email = lower(email) and email like '%@%'),
  mfa_required boolean not null default false,
  updated_at   timestamptz not null default now()
);
-- Only the Edge Functions read and write it (service role).
alter table public.user_accounts enable row level security;
grant select, insert, update, delete on public.user_accounts to service_role;

-- PIN mode: the data is open for reading, the same as before the users and roles.
create or replace function public.public_read() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public_read or not oauth_required from platform_settings where id = 1), true)
$$;

-- The email of the session, or '' if the session must have 2FA and does not have it.
-- All read rules (business_role, is_platform_admin) use this function.
create or replace function public.auth_email() returns text
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     and coalesce((select mfa_enabled from platform_settings where id = 1), false)
     and coalesce((select mfa_required from user_accounts
                   where email = lower(coalesce(auth.jwt() ->> 'email', ''))), false)
    then ''
    else lower(coalesce(auth.jwt() ->> 'email', ''))
  end
$$;
