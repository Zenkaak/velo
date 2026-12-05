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
    order by case e.tier when 'platinum' then 2 when 'gold' then 1 else 0 end desc,
             e.expires_at desc
    limit 1
  ), 'free');
$function$;

revoke all on function public.get_my_membership_tier() from public, anon;
grant execute on function public.get_my_membership_tier() to authenticated;