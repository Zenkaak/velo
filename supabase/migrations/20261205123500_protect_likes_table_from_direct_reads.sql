revoke select, insert, update, delete on table public.likes from anon, authenticated;
drop policy if exists "Users can view likes they sent or received" on public.likes;