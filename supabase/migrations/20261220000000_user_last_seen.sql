-- Users page, Activity column: when the user last used the desk. The admin function writes it
-- (action "seen") when a signed-in user opens the desk and then every 5 minutes while the tab is open.
alter table public.user_accounts add column last_seen_at timestamptz;
