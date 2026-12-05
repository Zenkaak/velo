alter table private.member_entitlements
  drop constraint if exists member_entitlements_tier_check;
alter table private.member_entitlements
  add constraint member_entitlements_tier_check check (tier in ('plus', 'gold', 'platinum'));

create or replace function public.get_my_membership_tier()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((
    select e.tier
    from private.member_entitlements e
    where e.user_id = (select auth.uid())
      and e.status = 'active'
      and e.starts_at <= now()
      and e.expires_at > now()
    order by case e.tier when 'platinum' then 3 when 'gold' then 2 when 'plus' then 1 else 0 end desc,
             e.expires_at desc
    limit 1
  ), 'free');
$function$;

revoke all on function public.get_my_membership_tier() from public, anon;
grant execute on function public.get_my_membership_tier() to authenticated;