revoke insert, update, delete on table public.likes from anon, authenticated;
revoke insert, update, delete on table public.user_passes from anon, authenticated;

drop policy if exists "Users can like as themselves" on public.likes;
drop policy if exists "Blocks prevent likes" on public.likes;
drop policy if exists "Users create their own passes" on public.user_passes;
drop policy if exists "user_passes_delete_gold_only" on public.user_passes;