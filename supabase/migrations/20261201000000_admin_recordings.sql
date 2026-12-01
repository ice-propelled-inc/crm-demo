-- Recordings of the administrator's side of fake calls (caller.html <-> Call Desk, browser to browser).
-- The Call Desk records both voices and uploads the file through a signed upload URL from the admin function;
-- the public URL goes to calls.admin_recording_url. calls.recording_url stays for the AI (Vapi) or Twilio recording.
alter table public.calls add column if not exists admin_recording_url text;

-- Public bucket: the <audio> player on the page reads the file directly. File names start with the call id.
-- Demo only: recordings hold test conversations, not real personal data.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', true, 52428800, array['audio/webm', 'audio/ogg', 'audio/mp4'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
