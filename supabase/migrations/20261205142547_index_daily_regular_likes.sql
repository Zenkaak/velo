create index if not exists likes_regular_daily_count_idx
on public.likes (from_user, created_at)
where is_priority is false;
