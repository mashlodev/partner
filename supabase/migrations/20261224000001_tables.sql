-- Everything lives in the "app" schema, which the API does not expose. Row-level security is on
-- with no policies, and no API role is granted anything, so the only way in is the functions in
-- the "public" schema.

create extension if not exists pgcrypto with schema extensions;

create schema app;
revoke all on schema app from public;

-- Mixed into device and network hashes, so they mean nothing outside this database.
create table app.pepper (
  only_row boolean primary key default true check (only_row),
  secret bytea not null default extensions.gen_random_bytes(32)
);
insert into app.pepper default values;

create table app.partners (
  id uuid primary key default gen_random_uuid(),
  partner_code text not null unique check (partner_code ~ '^[A-Z]{3}[A-Z2-9]{4}$'),
  -- One salt per partner: checking a code costs one slow hash, not one for each member.
  code_salt text not null,
  banker_key_hash text not null,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'completed', 'cancelled')),
  name text not null check (char_length(name) <= 80),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  hand_minor bigint not null check (hand_minor between 2 and 1000000000 and hand_minor % 2 = 0),
  n_hands int not null check (n_hands between 2 and 100),
  start_date date not null,
  due_day int not null check (due_day between 1 and 31),
  draw_day int not null check (draw_day between 1 and 31),
  grace_days int not null check (grace_days between 0 and 27),
  fee_kind text not null check (fee_kind in ('none', 'first-draw', 'fixed', 'percent', 'keep-hand')),
  -- Cents for a fixed fee, hundredths of a percent for a percentage.
  fee_value bigint check ((fee_value is not null) = (fee_kind in ('fixed', 'percent'))),
  draw_method text not null check (draw_method in ('banker', 'request', 'ballot', 'mixed')),
  locked_slots int not null check (locked_slots between 0 and n_hands),
  last_drawer_exempt boolean not null,
  default_after_days int check (default_after_days between 1 and 365),
  created_at timestamptz not null
);

create table app.members (
  partner_id uuid not null references app.partners,
  id text not null check (char_length(id) between 1 and 64),
  seq bigint generated always as identity,
  name text not null check (char_length(name) between 1 and 80),
  phone text check (char_length(phone) <= 30),
  halves int not null check (halves >= 0),
  has_app boolean not null,
  is_banker boolean not null default false,
  status text not null check (status in ('requested', 'active', 'defaulted', 'replaced')),
  added_by text not null check (added_by in ('banker', 'request')),
  joined_at timestamptz not null,
  partners_completed int not null default 0 check (partners_completed >= 0),
  trusted_by_banker boolean not null default false,
  preferred_period int,
  terms_accepted_at timestamptz,
  from_period int not null default 1,
  to_period int,
  primary key (partner_id, id)
);
create unique index one_banker on app.members (partner_id) where is_banker;

-- Which slot draws in which period is the position itself, so slots and periods need no tables.
create table app.slot_shares (
  partner_id uuid not null,
  position int not null check (position between 1 and 100),
  ord int not null,
  member_id text not null,
  halves int not null check (halves in (1, 2)),
  -- Deferrable, so one statement can move several slots past each other.
  primary key (partner_id, position, member_id) deferrable initially immediate,
  foreign key (partner_id, member_id) references app.members (partner_id, id)
);

create table app.throws (
  partner_id uuid not null,
  id text not null check (char_length(id) between 1 and 64),
  seq bigint generated always as identity,
  member_id text not null,
  period int not null check (period between 1 and 100),
  amount_minor bigint not null check (amount_minor > 0),
  method text not null check (method in ('cash', 'bank', 'lynk', 'other')),
  paid_on date not null,
  ref text check (char_length(ref) <= 80),
  entered_by text not null check (entered_by in ('member', 'banker')),
  status text not null check (status in ('pending', 'confirmed', 'rejected')),
  decided_at timestamptz,
  reason text check (char_length(reason) <= 300),
  primary key (partner_id, id),
  foreign key (partner_id, member_id) references app.members (partner_id, id)
);

create table app.draws (
  partner_id uuid not null references app.partners,
  id text not null check (char_length(id) between 1 and 64),
  seq bigint generated always as identity,
  period int not null check (period between 1 and 100),
  gross_minor bigint not null check (gross_minor > 0),
  fee_minor bigint not null,
  method text not null check (method in ('cash', 'bank', 'lynk', 'other')),
  ref text check (char_length(ref) <= 80),
  paid_at timestamptz not null,
  short_reason text check (char_length(short_reason) <= 300),
  primary key (partner_id, id)
);

create table app.draw_payouts (
  partner_id uuid not null,
  draw_id text not null,
  ord int not null,
  member_id text not null,
  amount_minor bigint not null,
  acknowledged_at timestamptz,
  problem text check (char_length(problem) <= 300),
  primary key (partner_id, draw_id, member_id),
  foreign key (partner_id, draw_id) references app.draws (partner_id, id),
  foreign key (partner_id, member_id) references app.members (partner_id, id)
);

create table app.reversals (
  partner_id uuid not null references app.partners,
  id text not null check (char_length(id) between 1 and 64),
  seq bigint generated always as identity,
  target_id text not null,
  reason text not null check (char_length(reason) <= 300),
  at timestamptz not null,
  primary key (partner_id, id),
  unique (partner_id, target_id)
);

create table app.swaps (
  partner_id uuid not null,
  id text not null check (char_length(id) between 1 and 64),
  seq bigint generated always as identity,
  slot_a int not null,
  slot_b int not null,
  requested_by text not null,
  reason text not null check (char_length(reason) <= 300),
  agreed_by text[] not null,
  status text not null default 'open' check (status in ('open', 'approved', 'declined')),
  primary key (partner_id, id),
  foreign key (partner_id, requested_by) references app.members (partner_id, id)
);

-- What happened, in order. Each row's hash covers the row before it, so a changed or missing row
-- shows up (app.broken_link). entry holds no phone numbers or codes.
create table app.audit_events (
  partner_id uuid not null references app.partners,
  seq int not null,
  id text not null check (char_length(id) between 1 and 64),
  entry jsonb not null,
  -- Creating a partner and resetting a code are kept here, but are not part of the members' log.
  in_log boolean not null,
  prev_hash bytea,
  hash bytea not null,
  primary key (partner_id, seq),
  unique (partner_id, id)
);

-- Replaced codes are kept, so a signed-out phone gets a clear answer.
create table app.member_codes (
  partner_id uuid not null references app.partners,
  code_hash text not null,
  member_id text not null,
  issued_at timestamptz not null,
  retired boolean not null default false,
  primary key (partner_id, code_hash)
);
create unique index one_code_each on app.member_codes (partner_id, member_id) where not retired;

-- Phones that have opened a partner, and the hash of the code or key they used.
create table app.phones (
  partner_id uuid not null references app.partners,
  code_hash text not null,
  device_hash bytea not null,
  primary key (partner_id, code_hash, device_hash)
);

-- A code is shown once. If the answer never arrived, the same phone can send the same request
-- again: the code is sealed with the request id and device id, and neither is stored here.
create table app.requests (
  request_hash bytea primary key,
  partner_id uuid not null references app.partners,
  sealed_code bytea not null
);

-- Wrong codes in a row, for each phone and partner.
create table app.guesses (
  partner_id uuid not null references app.partners,
  device_hash bytea not null,
  wrong int not null,
  locked_until timestamptz,
  primary key (partner_id, device_hash)
);

-- Recent events counted by app.wait_until. Rows are removed after an hour.
create table app.attempts (
  kind text not null,
  who bytea not null,
  at timestamptz not null
);
create index attempts_recent on app.attempts (kind, who, at);
create index attempts_old on app.attempts (at);

do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t.tablename);
  end loop;
end $$;

-- The ledger can't be rewritten, even by the functions here (BR-9, NFR-04).

create function app.no_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% on % is not allowed: records are never changed', tg_op, tg_table_name
    using errcode = 'restrict_violation';
end $$;

create trigger audit_events_fixed before update or delete on app.audit_events
  for each row execute function app.no_changes();
create trigger draws_fixed before update or delete on app.draws
  for each row execute function app.no_changes();
create trigger reversals_fixed before update or delete on app.reversals
  for each row execute function app.no_changes();
create trigger throws_kept before delete on app.throws
  for each row execute function app.no_changes();
create trigger payouts_kept before delete on app.draw_payouts
  for each row execute function app.no_changes();

-- A pending throw may be decided once. A payout may be answered until it is acknowledged.
create trigger throws_decided_once before update on app.throws
  for each row when (
    old.status <> 'pending'
    or (new.partner_id, new.id, new.member_id, new.period, new.amount_minor, new.method,
        new.paid_on, new.ref, new.entered_by)
      is distinct from
       (old.partner_id, old.id, old.member_id, old.period, old.amount_minor, old.method,
        old.paid_on, old.ref, old.entered_by)
  ) execute function app.no_changes();
create trigger payouts_answered_once before update on app.draw_payouts
  for each row when (
    old.acknowledged_at is not null
    or (new.partner_id, new.draw_id, new.ord, new.member_id, new.amount_minor)
      is distinct from (old.partner_id, old.draw_id, old.ord, old.member_id, old.amount_minor)
  ) execute function app.no_changes();

create trigger audit_events_no_truncate before truncate on app.audit_events
  for each statement execute function app.no_changes();
create trigger throws_no_truncate before truncate on app.throws
  for each statement execute function app.no_changes();
create trigger draws_no_truncate before truncate on app.draws
  for each statement execute function app.no_changes();
create trigger payouts_no_truncate before truncate on app.draw_payouts
  for each statement execute function app.no_changes();
create trigger reversals_no_truncate before truncate on app.reversals
  for each statement execute function app.no_changes();
