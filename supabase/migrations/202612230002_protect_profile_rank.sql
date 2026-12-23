-- Prevent authenticated clients from changing rank and points directly.
-- Existing browser code only updates avatar_url on profiles.
revoke update on table public.profiles from anon, authenticated, public;
grant update (avatar_url) on table public.profiles to authenticated;
