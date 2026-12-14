-- Prompt version history: each version of the business data also keeps the prompt text it made (phone and chat),
-- so the users of the business can read the prompts and the owner can roll back. The backend keeps the 10 newest
-- versions of each business (and the "created" version, the base of "Reset to seed files").

alter table public.business_data_history add column prompt_phone text;
alter table public.business_data_history add column prompt_chat text;
