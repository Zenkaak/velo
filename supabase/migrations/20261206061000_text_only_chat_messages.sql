-- Chat is text-only: reject the legacy Giphy media-message encoding on new writes.
-- NOT VALID preserves historical rows while enforcing the rule for future inserts/updates.
alter table public.messages
  add constraint messages_text_only_chat_body
  check (body !~* '^\\s*\\[gif:')
  not valid;
