-- The Edge Functions could not write the tool calls: the service role had no privileges on call_tools
-- (new tables do not get them automatically in this project), so logTool failed and the table stayed empty.

grant select, insert, update, delete on public.call_tools to service_role;
