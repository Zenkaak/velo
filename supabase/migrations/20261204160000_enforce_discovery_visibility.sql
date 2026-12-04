-- Enforce account visibility settings in the discovery feed.
create or replace function public.get_discovery_feed()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'profile',
    (
      select jsonb_build_object(
        'gender', p.gender,
        'interested_in', p.interested_in,
        'is_complete', p.is_complete
      )
      from public.profiles p
      where p.id = (select auth.uid())
      limit 1
    ),
    'people',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', candidate.id,
          'display_name', candidate.display_name,
          'age', extract(year from age(current_date::timestamp, candidate.birth_date::timestamp))::integer,
          'gender', candidate.gender,
          'interested_in', candidate.interested_in,
          'city', candidate.city,
          'bio', candidate.bio,
          'avatar_url', candidate.avatar_url
        )
      )
      from (
        select p.*
        from public.profiles p
        where (select auth.uid()) is not null
          and p.id <> (select auth.uid())
          and p.is_complete is true
          and p.birth_date is not null
          and p.birth_date <= current_date - interval '18 years'
          and p.birth_date >= current_date - interval '120 years'
          and coalesce((
            select (ms.settings->>'enableDiscovery')::boolean
            from public.member_settings ms
            where ms.user_id = p.id
          ), true) is true
          and (
            coalesce((
              select ms.settings->>'visibility'
              from public.member_settings ms
              where ms.user_id = p.id
            ), 'standard') <> 'incognito'
            or exists (
              select 1 from public.likes prior_like
              where prior_like.from_user = p.id
                and prior_like.to_user = (select auth.uid())
            )
          )
          and not exists (
            select 1 from public.user_blocks b
            where (b.blocker_id = (select auth.uid()) and b.blocked_id = p.id)
               or (b.blocker_id = p.id and b.blocked_id = (select auth.uid()))
          )
        order by p.created_at desc
        limit 100
      ) candidate
    ), '[]'::jsonb),
    'liked_ids',
    coalesce((
      select jsonb_agg(l.to_user)
      from public.likes l
      where l.from_user = (select auth.uid())
    ), '[]'::jsonb),
    'blocked_ids',
    coalesce((
      select jsonb_agg(b.blocked_id)
      from public.user_blocks b
      where b.blocker_id = (select auth.uid())
    ), '[]'::jsonb),
    'passed_ids',
    coalesce((
      select jsonb_agg(p.passed_user_id)
      from public.user_passes p
      where p.user_id = (select auth.uid())
    ), '[]'::jsonb)
  )
  where (select auth.uid()) is not null;
$function$;

revoke all on function public.get_discovery_feed() from public, anon;
grant execute on function public.get_discovery_feed() to authenticated;
