-- Permit the owner's upsert path to update an existing heart reaction.
-- The same ownership and received-message rules used for INSERT remain enforced.
drop policy if exists "Members can update their own message reactions" on public.message_reactions;
create policy "Members can update their own message reactions"
  on public.message_reactions
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.messages msg
      join public.matches mt on mt.id = msg.match_id
      where msg.id = message_reactions.message_id
        and msg.sender_id <> (select auth.uid())
        and ((select auth.uid()) = mt.user_one or (select auth.uid()) = mt.user_two)
        and not private.is_blocked_in_match(mt.id)
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.messages msg
      join public.matches mt on mt.id = msg.match_id
      where msg.id = message_reactions.message_id
        and msg.sender_id <> (select auth.uid())
        and ((select auth.uid()) = mt.user_one or (select auth.uid()) = mt.user_two)
        and not private.is_blocked_in_match(mt.id)
    )
  );
