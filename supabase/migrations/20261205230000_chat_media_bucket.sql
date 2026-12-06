-- Private chat-media storage bucket (photos & voice notes shared inside mutual matches)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  false,
  10485760,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'audio/webm',
    'audio/mp4',
    'audio/ogg',
    'audio/mpeg',
    'audio/wav',
    'audio/aac'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Match participants can view chat media" on storage.objects;
create policy "Match participants can view chat media"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'chat-media'
  and exists (
    select 1
    from public.matches m
    where m.id::text = (storage.foldername(name))[1]
      and (m.user_one = (select auth.uid()) or m.user_two = (select auth.uid()))
      and not private.is_blocked_in_match(m.id)
  )
);

drop policy if exists "Match participants can upload own chat media" on storage.objects;
create policy "Match participants can upload own chat media"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'chat-media'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1
    from public.matches m
    where m.id::text = (storage.foldername(name))[1]
      and (m.user_one = (select auth.uid()) or m.user_two = (select auth.uid()))
      and not private.is_blocked_in_match(m.id)
  )
);

drop policy if exists "Senders can delete own chat media" on storage.objects;
create policy "Senders can delete own chat media"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'chat-media'
  and (storage.foldername(name))[2] = (select auth.uid())::text
);
