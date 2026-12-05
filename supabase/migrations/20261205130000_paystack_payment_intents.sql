alter table private.member_entitlements drop constraint if exists member_entitlements_tier_check;
alter table private.member_entitlements
  add constraint member_entitlements_tier_check check (tier in ('plus', 'gold', 'platinum'));

create table if not exists private.payment_intents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('paystack', 'mpesa_daraja')),
  provider_reference text not null unique,
  tier text not null check (tier in ('plus', 'gold', 'platinum')),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'KES' check (currency = 'KES'),
  duration_days integer not null check (duration_days in (7, 30, 180)),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'cancelled')),
  authorization_url text,
  provider_transaction_id text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists payment_intents_user_created_idx
  on private.payment_intents(user_id, created_at desc);

alter table private.payment_intents enable row level security;
revoke all on table private.payment_intents from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on table private.payment_intents to service_role;
