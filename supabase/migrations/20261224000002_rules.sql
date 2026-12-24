-- The rules in src/core, inside the database. src/core is the reference: supabase/tests sends the
-- same random events to both and expects the same answers. Checks run in the same order as there,
-- because the first one that fails is the one people see.

-- Refusals -----------------------------------------------------------------------------------

-- Stops the event and undoes it. The API turns this into {"error": {"code", "field"}}.
create function app.refuse(code text, field text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'PRDNA', message = code, detail = field;
end $$;

-- Reading JSON -------------------------------------------------------------------------------

-- The time a request started, to the millisecond like the phones. Tests replace this.
create function app.clock() returns timestamptz
language sql stable set search_path = '' as $$
  select date_trunc('milliseconds', now())
$$;

create function app.instant(at timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

create function app.day(date date) returns text
language sql immutable set search_path = '' as $$
  select to_char(date, 'YYYY-MM-DD')
$$;

-- A whole number, or null for anything else.
create function app.whole(value jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(value) = 'number' then
    case when abs(value::numeric) < 1e15 and value::numeric = trunc(value::numeric)
      then value::numeric::bigint end
  end
$$;

-- Trims every kind of space that JavaScript's trim() does.
create function app.trimmed(value text) returns text
language sql immutable set search_path = '' as $$
  select btrim(value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
$$;

create function app.is_blank(value text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(app.trimmed(value), '') = ''
$$;

-- "YYYY-MM-DD" if it is a real day, or null.
create function app.parse_date(value text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if value !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return make_date(left(value, 4)::int, substr(value, 6, 2)::int, right(value, 2)::int);
exception when datetime_field_overflow then
  return null;
end $$;

-- Dates --------------------------------------------------------------------------------------

create function app.jamaica_date(at timestamptz) returns date
language sql immutable set search_path = '' as $$
  select (at at time zone 'UTC' - interval '5 hours')::date
$$;

-- The given day in a month counted from year 0, or that month's last day if it is shorter.
create function app.day_in_month(month_index int, day int) returns date
language sql immutable set search_path = '' as $$
  select first + least(day, (first + interval '1 month')::date - first) - 1
  from (select make_date(month_index / 12, month_index % 12 + 1, 1) as first) as month
$$;

-- The month period 1 draws in: the first draw day on or after the start date.
create function app.first_draw_month(p app.partners) returns int
language sql immutable set search_path = '' as $$
  select month + case when app.day_in_month(month, p.draw_day) < p.start_date then 1 else 0 end
  from (select (extract(year from p.start_date) * 12 + extract(month from p.start_date) - 1)::int
    as month) as start
$$;

create function app.draw_date(p app.partners, period int) returns date
language sql immutable set search_path = '' as $$
  select app.day_in_month(app.first_draw_month(p) + period - 1, p.draw_day)
$$;

-- The period whose draw is next. Draw day itself still belongs to that period.
create function app.current_period(p app.partners, today date) returns int
language sql immutable set search_path = '' as $$
  select coalesce(min(period), p.n_hands)::int
  from generate_series(1, p.n_hands) as period
  where app.draw_date(p, period) >= today
$$;

create function app.period_is_open(p app.partners, period bigint, at timestamptz) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(period between 1 and app.current_period(p, app.jamaica_date(at)), false)
$$;

-- Money: whole cents only --------------------------------------------------------------------

create function app.pot_minor(p app.partners, period int) returns bigint
language sql immutable set search_path = '' as $$
  select p.hand_minor
    * (p.n_hands - case when p.last_drawer_exempt and period = p.n_hands then 1 else 0 end)
$$;

create function app.fee_on(p app.partners, collected bigint) returns bigint
language sql immutable set search_path = '' as $$
  select case p.fee_kind
    when 'fixed' then least(p.fee_value, collected)
    when 'keep-hand' then least(p.hand_minor, collected)
    when 'percent' then (collected * p.fee_value + 5000) / 10000
    else 0
  end
$$;

-- The ledger ---------------------------------------------------------------------------------

create function app.is_reversed(partner uuid, target text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from app.reversals r where r.partner_id = partner and r.target_id = target)
$$;

-- A slot has drawn once any of its pot has been paid out.
create function app.has_drawn(partner uuid, slot bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select from app.draws d
    where d.partner_id = partner and d.period = slot and not app.is_reversed(partner, d.id)
  )
$$;

-- Throws that still count: pending or confirmed, and not reversed.
create function app.live_throws(partner uuid) returns setof app.throws
language sql stable set search_path = '' as $$
  select t.* from app.throws t
  where t.partner_id = partner and t.status <> 'rejected'
    and not exists (
      select from app.reversals r where r.partner_id = partner and r.target_id = t.id
    )
$$;

create function app.due_minor(p app.partners, m app.members, in_period int) returns bigint
language sql stable set search_path = '' as $$
  select case
    when m.status = 'requested' or in_period < m.from_period or in_period > m.to_period then 0
    else p.hand_minor / 2 * (m.halves - case
      when p.last_drawer_exempt and in_period = p.n_hands then coalesce((
        select s.halves from app.slot_shares s
        where s.partner_id = p.id and s.position = in_period and s.member_id = m.id
      ), 0)
      else 0
    end)
  end
$$;

-- Whether a member holds part of any of these slots.
create function app.owns(partner uuid, member text, slots int[]) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select from app.slot_shares s
    where s.partner_id = partner and s.member_id = member and s.position = any (slots)
  )
$$;

create function app.is_trusted(m app.members) returns boolean
language sql immutable set search_path = '' as $$
  select m.is_banker or m.trusted_by_banker or m.partners_completed > 0
$$;

-- The first locked slot held by someone who isn't trusted, or null.
create function app.locked_slot_problem(p app.partners) returns int
language sql stable set search_path = '' as $$
  select min(s.position) from app.slot_shares s
  join app.members m on m.partner_id = s.partner_id and m.id = s.member_id
  where s.partner_id = p.id and s.position <= p.locked_slots and not app.is_trusted(m)
$$;

-- Terms and members --------------------------------------------------------------------------

-- Checks the terms and puts them on the partner row given.
create function app.with_terms(p app.partners, terms jsonb) returns app.partners
language plpgsql set search_path = '' as $$
declare
  fee jsonb := terms -> 'fee';
  hand bigint := app.whole(terms -> 'handMinor');
  hands bigint := app.whole(terms -> 'nHands');
  due bigint := app.whole(terms -> 'dueDay');
  draw bigint := app.whole(terms -> 'drawDay');
  grace bigint := app.whole(terms -> 'graceDays');
  locked bigint := app.whole(terms -> 'lockedSlots');
  threshold bigint := app.whole(terms -> 'defaultAfterDays');
begin
  p.start_date := app.parse_date(terms ->> 'startDate');
  p.fee_kind := fee ->> 'kind';
  p.fee_value := case p.fee_kind
    when 'fixed' then app.whole(fee -> 'amountMinor')
    when 'percent' then app.whole(fee -> 'basisPoints')
  end;

  if app.is_blank(terms ->> 'name') then perform app.refuse('NAME_REQUIRED', 'name'); end if;
  if char_length(terms ->> 'name') > 80 then perform app.refuse('TOO_LONG', 'name'); end if;
  if hand is null or hand not between 2 and 1000000000 or hand % 2 <> 0 then
    perform app.refuse('HAND_INVALID', 'handMinor');
  end if;
  if hands is null or hands not between 2 and 100 then
    perform app.refuse('HANDS_INVALID', 'nHands');
  end if;
  if p.start_date is null then perform app.refuse('DATE_INVALID', 'startDate'); end if;
  if due is null or due not between 1 and 31 then perform app.refuse('DAY_INVALID', 'dueDay'); end if;
  if draw is null or draw not between 1 and 31 then
    perform app.refuse('DAY_INVALID', 'drawDay');
  end if;
  if grace is null or grace not between 0 and 27 then
    perform app.refuse('GRACE_INVALID', 'graceDays');
  end if;
  if p.fee_kind is null
    or p.fee_kind not in ('none', 'first-draw', 'fixed', 'percent', 'keep-hand')
    or (p.fee_kind = 'fixed' and coalesce(p.fee_value, 0) not between 1 and hand * (hands - 1) - 1)
    or (p.fee_kind = 'percent' and coalesce(p.fee_value, 0) not between 1 and 9999)
  then
    perform app.refuse('FEE_INVALID', 'fee');
  end if;
  if locked is null or locked not between 0 and hands then
    perform app.refuse('LOCKED_SLOTS_INVALID', 'lockedSlots');
  end if;
  if terms -> 'defaultAfterDays' is distinct from 'null'
    and coalesce(threshold, 0) not between 1 and 365
  then
    perform app.refuse('THRESHOLD_INVALID', 'defaultAfterDays');
  end if;

  p.name := terms ->> 'name';
  p.currency := terms ->> 'currency';
  p.hand_minor := hand;
  p.n_hands := hands;
  p.due_day := due;
  p.draw_day := draw;
  p.grace_days := grace;
  p.draw_method := terms ->> 'drawMethod';
  p.locked_slots := locked;
  p.last_drawer_exempt := (terms ->> 'lastDrawerExempt')::boolean;
  p.default_after_days := threshold;
  return p;
end $$;

-- Text people type, longest first refused.
create function app.check_lengths(event jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  text_field record;
begin
  for text_field in
    select * from (values ('name', 80), ('phone', 30), ('reason', 300), ('ref', 80),
      ('shortReason', 300)) as limits (name, longest)
  loop
    if char_length(event ->> text_field.name) > text_field.longest then
      perform app.refuse('TOO_LONG', text_field.name);
    end if;
  end loop;
end $$;

-- Checks a new member and adds them. The row comes with everything that isn't typed by a person.
create function app.add_member(m app.members, person jsonb, at timestamptz) returns app.members
language plpgsql set search_path = '' as $$
begin
  m.name := app.trimmed(person ->> 'name');
  if coalesce(m.name, '') = '' then perform app.refuse('NAME_REQUIRED', 'name'); end if;
  if m.halves is null or m.halves < (case when m.is_banker then 0 else 1 end) then
    perform app.refuse('HANDS_INVALID', 'halves');
  end if;
  if exists (select from app.members x where x.partner_id = m.partner_id and x.id = m.id) then
    perform app.refuse('ID_TAKEN', 'memberId');
  end if;
  insert into app.members (partner_id, id, name, phone, halves, has_app, is_banker, status, added_by,
    joined_at, partners_completed, preferred_period, terms_accepted_at, from_period)
  values (m.partner_id, m.id, m.name, person ->> 'phone', m.halves, m.has_app, m.is_banker, m.status,
    m.added_by, at, coalesce(app.whole(person -> 'partnersCompleted'), 0),
    app.whole(person -> 'preferredPeriod'), m.terms_accepted_at, coalesce(m.from_period, 1))
  returning * into m;
  return m;
end $$;

-- Halves asked for. Larger than any partner becomes null, so it can't overflow.
create function app.halves_of(person jsonb) returns int
language sql immutable set search_path = '' as $$
  select case when app.whole(person -> 'halves') between -1 and 100000
    then app.whole(person -> 'halves')::int end
$$;

-- Puts a member's hands in open slots, starting with the one asked for.
create function app.seat(p app.partners, m app.members, asked jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  wanted bigint := app.whole(asked);
  hands_left int := m.halves;
  taken int;
  size int;
  slot int;
begin
  if asked is not null and asked <> 'null' then
    if wanted is null or wanted not between 1 and p.n_hands then
      perform app.refuse('SLOT_NOT_FOUND', 'slot-' || (asked #>> '{}'));
    end if;
    if wanted <= p.locked_slots and not app.is_trusted(m) then
      perform app.refuse('SLOT_LOCKED', 'slot-' || wanted);
    end if;
    select coalesce(sum(s.halves), 0) into taken from app.slot_shares s
      where s.partner_id = p.id and s.position = wanted;
    -- An empty slot takes a whole hand if there is one. A half-filled slot takes only a half.
    size := case when taken = 0 then least(hands_left, 2) else hands_left % 2 end;
    if size = 0 or taken + size > 2 then
      perform app.refuse('SLOT_TAKEN', 'slot-' || wanted);
    end if;
    insert into app.slot_shares (partner_id, position, ord, member_id, halves)
      select p.id, wanted, coalesce(max(s.ord), 0) + 1, m.id, size from app.slot_shares s
      where s.partner_id = p.id and s.position = wanted;
    hands_left := hands_left - size;
  end if;

  for slot in
    select n from generate_series(case when app.is_trusted(m) then 1 else p.locked_slots + 1 end,
      p.n_hands) as n
    where not exists (
      select from app.slot_shares s where s.partner_id = p.id and s.position = n
    )
    order by n
  loop
    exit when hands_left <= 0;
    size := least(hands_left, 2);
    insert into app.slot_shares (partner_id, position, ord, member_id, halves)
      values (p.id, slot, 1, m.id, size);
    hands_left := hands_left - size;
  end loop;
  if hands_left > 0 then perform app.refuse('NO_OPEN_SLOT', 'halves'); end if;
end $$;

-- Draw order ---------------------------------------------------------------------------------

-- Reorders the slots: the slot now at new_order[n] becomes slot n.
create function app.reorder(partner uuid, new_order int[]) returns void
language sql set search_path = '' as $$
  update app.slot_shares s set position = o.new_position
  from unnest(new_order) with ordinality as o (old_position, new_position)
  where s.partner_id = partner and s.position = o.old_position and o.old_position <> o.new_position
$$;

-- Multiplies like JavaScript's Math.imul, but unsigned. The halves keep it inside a bigint.
create function app.imul(a bigint, b bigint) returns bigint
language sql immutable set search_path = '' as $$
  select (a * (b & 65535) + (((a * (b >> 16)) & 65535) << 16)) & 4294967295
$$;

-- mulberry32, giving the same order as the app for the same seed, so anyone can repeat a ballot.
create function app.ballot(p app.partners, pinned int[], seed bigint) returns void
language plpgsql set search_path = '' as $$
declare
  free int[];
  trusted int[];
  pool int[];
  shuffled int[] := '{}'::int[];
  new_order int[] := array(select generate_series(1, p.n_hands));
  state bigint := seed & 4294967295;
  locked int;
  t bigint;
  pick int;
  missing bigint;
begin
  select n into missing from unnest(pinned) with ordinality as x (n, ord)
    where n is null or n not between 1 and p.n_hands order by ord limit 1;
  if found then perform app.refuse('SLOT_NOT_FOUND', 'slot-' || coalesce(missing, 0)); end if;

  free := array(select n from generate_series(1, p.n_hands) as n where n <> all (pinned) order by n);
  trusted := array(
    select n from unnest(free) as n
    where not exists (
      select from app.slot_shares s
      join app.members m on m.partner_id = s.partner_id and m.id = s.member_id
      where s.partner_id = p.id and s.position = n and not app.is_trusted(m)
    )
    order by n
  );
  locked := (select count(*) from unnest(free) as n where n <= p.locked_slots);
  if cardinality(trusted) < locked then
    perform app.refuse('SLOT_LOCKED', 'slot-' || free[cardinality(trusted) + 1]);
  end if;

  -- Trusted members are drawn first, for the locked slots. Everyone left is drawn for the rest.
  for round in 1..2 loop
    pool := case round when 1 then trusted else
      array(select n from unnest(free) as n where n <> all (shuffled) order by n) end;
    while cardinality(pool) > 0 loop
      state := (state + 1831565813) & 4294967295;
      t := app.imul(state # (state >> 15), state | 1);
      t := t # ((t + app.imul(t # (t >> 7), t | 61)) & 4294967295);
      pick := (((t # (t >> 14)) * cardinality(pool)) >> 32) + 1;
      shuffled := shuffled || pool[pick];
      pool := pool[:pick - 1] || pool[pick + 1:];
    end loop;
    if round = 1 then shuffled := shuffled[:locked]; end if;
  end loop;
  for n in 1..cardinality(free) loop
    new_order[free[n]] := shuffled[n];
  end loop;
  perform app.reorder(p.id, new_order);
end $$;

-- Events -------------------------------------------------------------------------------------

-- Who may send each event, and while the partner is in which status.
--   banker: only the banker.
--   self: only the member it is about, or the banker for a member with no app.
--   either: the member it is about, or the banker for anyone.
--   anyone: the event itself checks.
create table app.event_rules (
  type text primary key,
  who text not null check (who in ('banker', 'self', 'either', 'anyone')),
  statuses text[] not null
);
alter table app.event_rules enable row level security;
insert into app.event_rules values
  ('update-terms', 'banker', '{draft}'),
  ('add-member', 'banker', '{draft}'),
  ('request-join', 'anyone', '{draft}'),
  ('approve-join', 'banker', '{draft}'),
  ('remove-member', 'banker', '{draft}'),
  ('trust-member', 'banker', '{draft}'),
  ('move-slot', 'banker', '{draft}'),
  ('pair-halves', 'banker', '{draft}'),
  ('sort-slots', 'banker', '{draft}'),
  ('ballot', 'banker', '{draft}'),
  ('accept-terms', 'self', '{draft,active}'),
  ('start', 'banker', '{draft}'),
  ('cancel', 'banker', '{draft}'),
  ('record-throw', 'either', '{active,completed}'),
  ('confirm-throw', 'banker', '{active,completed}'),
  ('reject-throw', 'banker', '{active,completed}'),
  ('reverse-throw', 'banker', '{active,completed}'),
  ('pay-draw', 'banker', '{active,completed}'),
  ('acknowledge-draw', 'self', '{active,completed}'),
  ('dispute-draw', 'self', '{active,completed}'),
  ('reverse-draw', 'banker', '{active,completed}'),
  ('request-swap', 'self', '{active}'),
  ('agree-swap', 'self', '{active}'),
  ('decline-swap', 'anyone', '{active}'),
  ('approve-swap', 'banker', '{active}'),
  ('mark-default', 'banker', '{active,completed}'),
  ('replace-member', 'banker', '{active}'),
  ('pause', 'banker', '{active}'),
  ('resume', 'banker', '{paused}');

-- actor is {"role": "banker" | "member" | "guest", "memberId"?}, as decided by the server.
create function app.may_do(partner uuid, who text, actor jsonb, event jsonb) returns boolean
language plpgsql stable set search_path = '' as $$
declare
  role text := actor ->> 'role';
  m app.members;
begin
  if who = 'anyone' then return true; end if;
  if role = 'banker' and who <> 'self' then return true; end if;
  if role = 'guest' or who = 'banker' then return false; end if;
  select * into m from app.members x where x.partner_id = partner and x.id = event ->> 'memberId';
  if not found or m.status = 'requested' then return false; end if;
  if role = 'banker' then return m.is_banker or not m.has_app; end if;
  return m.id = actor ->> 'memberId';
end $$;

create function app.setup_event(p app.partners, event jsonb, at timestamptz) returns void
language plpgsql set search_path = '' as $$
declare
  type text := event ->> 'type';
  member text := event ->> 'memberId';
  from_slot bigint := app.whole(event -> 'from');
  to_slot bigint := app.whole(event -> 'to');
  m app.members;
  problem record;
  positions int[];
begin
  if type in ('approve-join', 'remove-member', 'trust-member') then
    select * into m from app.members x where x.partner_id = p.id and x.id = member;
    if not found or (type = 'approve-join' and m.status <> 'requested') then
      perform app.refuse('MEMBER_NOT_FOUND', 'memberId');
    end if;
  end if;

  case type
  when 'update-terms' then
    p := app.with_terms(p, event -> 'terms');
    if exists (
      select from app.slot_shares s where s.partner_id = p.id and s.position > p.n_hands
    ) then
      perform app.refuse('SLOTS_IN_USE', 'nHands');
    end if;
    update app.partners x set name = p.name, currency = p.currency, hand_minor = p.hand_minor,
      n_hands = p.n_hands, start_date = p.start_date, due_day = p.due_day, draw_day = p.draw_day,
      grace_days = p.grace_days, fee_kind = p.fee_kind, fee_value = p.fee_value,
      draw_method = p.draw_method, locked_slots = p.locked_slots,
      last_drawer_exempt = p.last_drawer_exempt, default_after_days = p.default_after_days
    where x.id = p.id;
    -- They accepted the old terms, so they need to see the new ones.
    update app.members x set terms_accepted_at = null where x.partner_id = p.id;

  when 'add-member' then
    m.partner_id := p.id;
    m.id := member;
    m.halves := app.halves_of(event);
    m.has_app := (event ->> 'hasApp')::boolean;
    m.is_banker := false;
    m.status := 'active';
    m.added_by := 'banker';
    m := app.add_member(m, event - 'preferredPeriod', at);
    perform app.seat(p, m, event -> 'slot');

  when 'request-join' then
    m.partner_id := p.id;
    m.id := member;
    m.halves := app.halves_of(event);
    m.has_app := true;
    m.is_banker := false;
    m.status := 'requested';
    m.added_by := 'request';
    -- The invite shows the terms, so asking to join accepts them (FR-04).
    m.terms_accepted_at := at;
    perform app.add_member(m, event - 'partnersCompleted', at);

  when 'approve-join' then
    update app.members x set status = 'active' where x.partner_id = p.id and x.id = member;
    perform app.seat(p, m, event -> 'slot');

  when 'remove-member' then
    if m.is_banker then perform app.refuse('CANNOT_REMOVE_BANKER', 'memberId'); end if;
    delete from app.slot_shares s where s.partner_id = p.id and s.member_id = member;
    delete from app.members x where x.partner_id = p.id and x.id = member;

  when 'trust-member' then
    update app.members x set trusted_by_banker = true where x.partner_id = p.id and x.id = member;

  when 'move-slot' then
    if from_slot is null or from_slot not between 1 and p.n_hands then
      perform app.refuse('SLOT_NOT_FOUND', 'slot-' || (event ->> 'from'));
    end if;
    if to_slot is null or to_slot not between 1 and p.n_hands then
      perform app.refuse('SLOT_NOT_FOUND', 'slot-' || (event ->> 'to'));
    end if;
    positions := array(select n from generate_series(1, p.n_hands) as n where n <> from_slot order by n);
    perform app.reorder(p.id, positions[:to_slot - 1] || from_slot::int || positions[to_slot:]);
    if app.locked_slot_problem(p) is not null then
      perform app.refuse('SLOT_LOCKED', 'slot-' || app.locked_slot_problem(p));
    end if;

  when 'pair-halves' then
    for problem in
      select x.position, coalesce(sum(s.halves), 0) as halves
      from (values (1, from_slot, event ->> 'from'), (2, to_slot, event ->> 'to'))
        as x (ord, slot, position)
      left join app.slot_shares s on s.partner_id = p.id and s.position = x.slot
      group by x.ord, x.slot, x.position
      having coalesce(sum(s.halves), 0) <> 1
      order by x.ord
    loop
      perform app.refuse(case
        when app.whole(problem.position::jsonb) not between 1 and p.n_hands then 'SLOT_NOT_FOUND'
        when problem.halves = 0 then 'SLOT_OPEN'
        else 'SLOT_TAKEN'
      end, 'slot-' || problem.position);
    end loop;
    if from_slot = to_slot then perform app.refuse('SLOT_TAKEN', 'slot-' || to_slot); end if;
    update app.slot_shares s
      set position = to_slot, ord = 1 + (
        select max(o.ord) from app.slot_shares o where o.partner_id = p.id and o.position = to_slot
      )
      where s.partner_id = p.id and s.position = from_slot;

  when 'sort-slots' then
    if event ->> 'order' not in ('trust', 'joined') then
      raise exception 'unknown order' using errcode = 'invalid_parameter_value';
    end if;
    -- A shared slot goes by its later owner. Open slots go last.
    perform app.reorder(p.id, array(
      select n from generate_series(1, p.n_hands) as n
      left join (
        select s.position, max(ranks.rank) as rank from app.slot_shares s
        join (
          select x.id, case
            when event ->> 'order' = 'joined'
              then (row_number() over (order by x.joined_at, x.seq))::float8
            when x.is_banker then '-infinity'::float8
            -- Vouched for by the banker: after proven members, before new ones.
            when x.partners_completed > 0 then -x.partners_completed
            when x.trusted_by_banker then -0.5
            else 0
          end as rank
          from app.members x where x.partner_id = p.id
        ) as ranks on ranks.id = s.member_id
        where s.partner_id = p.id
        group by s.position
      ) as slots on slots.position = n
      order by slots.rank nulls last, n
    ));

  when 'ballot' then
    if app.whole(event -> 'seed') is null then
      raise exception 'a ballot needs a seed' using errcode = 'invalid_parameter_value';
    end if;
    perform app.ballot(p,
      array(select app.whole(x)::int from jsonb_array_elements(event -> 'pinned') as x),
      app.whole(event -> 'seed'));

  when 'accept-terms' then
    update app.members x set terms_accepted_at = at where x.partner_id = p.id and x.id = member;

  when 'start' then
    select n, coalesce(sum(s.halves), 0) as halves into problem
      from generate_series(1, p.n_hands) as n
      left join app.slot_shares s on s.partner_id = p.id and s.position = n
      group by n having coalesce(sum(s.halves), 0) < 2 order by n limit 1;
    if found then
      perform app.refuse(case problem.halves when 0 then 'SLOT_OPEN' else 'HALF_UNPAIRED' end,
        'slot-' || problem.n);
    end if;
    if app.locked_slot_problem(p) is not null then
      perform app.refuse('SLOT_LOCKED', 'slot-' || app.locked_slot_problem(p));
    end if;
    if p.fee_kind = 'first-draw' and exists (
      select from app.slot_shares s
      join app.members x on x.partner_id = s.partner_id and x.id = s.member_id
      where s.partner_id = p.id and s.position = 1 and not x.is_banker
    ) then
      perform app.refuse('BANKER_NOT_FIRST', 'slot-1');
    end if;
    delete from app.members x where x.partner_id = p.id and x.status = 'requested';
    update app.partners x set status = 'active' where x.id = p.id;

  when 'cancel' then
    update app.partners x set status = 'cancelled' where x.id = p.id;
  end case;
end $$;

create function app.throw_event(
  p app.partners, actor jsonb, event_id text, event jsonb, at timestamptz
) returns void
language plpgsql set search_path = '' as $$
declare
  type text := event ->> 'type';
  by_banker boolean := actor ->> 'role' = 'banker';
  in_period bigint := app.whole(event -> 'period');
  amount bigint := app.whole(event -> 'amountMinor');
  paid_on date := app.parse_date(event ->> 'paidOn');
  m app.members;
  t app.throws;
  due bigint;
  owed bigint;
begin
  if type = 'record-throw' then
    select * into m from app.members x where x.partner_id = p.id and x.id = event ->> 'memberId';
    if not found then perform app.refuse('MEMBER_NOT_FOUND', 'memberId'); end if;
    if not app.period_is_open(p, in_period, at) then
      perform app.refuse('PERIOD_NOT_OPEN', 'period');
    end if;
    if paid_on is null then perform app.refuse('DATE_INVALID', 'paidOn'); end if;
    if paid_on > app.jamaica_date(at) then perform app.refuse('DATE_IN_FUTURE', 'paidOn'); end if;

    due := app.due_minor(p, m, in_period::int);
    if due = 0 then perform app.refuse('NOTHING_OWED', 'period'); end if;
    select due - coalesce(sum(x.amount_minor), 0) into owed from app.live_throws(p.id) x
      where x.member_id = m.id and x.period = in_period;
    if owed = 0 then perform app.refuse('ALREADY_THROWN', 'period'); end if;
    if amount is null or amount <= 0 then perform app.refuse('AMOUNT_INVALID', 'amountMinor'); end if;
    if amount > owed then perform app.refuse('AMOUNT_TOO_HIGH', 'amountMinor'); end if;

    -- The banker has the money in hand, so there is nothing left to confirm (FR-23).
    insert into app.throws (partner_id, id, member_id, period, amount_minor, method, paid_on, ref,
      entered_by, status, decided_at)
    values (p.id, event_id, m.id, in_period, amount, event ->> 'method', paid_on, event ->> 'ref',
      case when by_banker then 'banker' else 'member' end,
      case when by_banker then 'confirmed' else 'pending' end,
      case when by_banker then at end);
    return;
  end if;

  select * into t from app.throws x where x.partner_id = p.id and x.id = event ->> 'throwId';
  if not found then perform app.refuse('THROW_NOT_FOUND', 'throwId'); end if;
  if type = 'reverse-throw' then
    if t.status <> 'confirmed' then perform app.refuse('THROW_NOT_CONFIRMED', 'throwId'); end if;
    if app.is_reversed(p.id, t.id) then perform app.refuse('ALREADY_REVERSED', 'throwId'); end if;
    -- The money has gone out, so the draw has to be reversed first.
    if app.has_drawn(p.id, t.period) then perform app.refuse('DRAW_ALREADY_PAID', 'throwId'); end if;
    insert into app.reversals (partner_id, id, target_id, reason, at)
      values (p.id, event_id, t.id, event ->> 'reason', at);
  else
    if t.status <> 'pending' then perform app.refuse('THROW_NOT_PENDING', 'throwId'); end if;
    update app.throws x
      set status = case type when 'confirm-throw' then 'confirmed' else 'rejected' end,
        decided_at = at,
        reason = case type when 'reject-throw' then event ->> 'reason' end
      where x.partner_id = p.id and x.id = t.id;
  end if;
end $$;

create function app.draw_event(p app.partners, event_id text, event jsonb, at timestamptz)
returns void
language plpgsql set search_path = '' as $$
declare
  type text := event ->> 'type';
  draw text := event ->> 'drawId';
  in_period bigint := app.whole(event -> 'period');
  collected bigint;
  gross_before bigint;
  fee_before bigint;
  is_short boolean;
  net_left bigint;
  halves_left int;
  amount bigint;
  share record;
  payout app.draw_payouts;
begin
  if type = 'pay-draw' then
    if not app.period_is_open(p, in_period, at) then
      perform app.refuse('PERIOD_NOT_OPEN', 'period');
    end if;
    select coalesce(sum(x.amount_minor), 0) into collected from app.live_throws(p.id) x
      where x.period = in_period and x.status = 'confirmed';
    select coalesce(sum(d.gross_minor), 0), coalesce(sum(d.fee_minor), 0)
      into gross_before, fee_before from app.draws d
      where d.partner_id = p.id and d.period = in_period and not app.is_reversed(p.id, d.id);
    if collected - gross_before <= 0 then perform app.refuse('NOTHING_TO_PAY', 'period'); end if;
    is_short := collected < app.pot_minor(p, in_period::int);
    if is_short and app.is_blank(event ->> 'shortReason') then
      perform app.refuse('POT_SHORT', 'shortReason');
    end if;

    -- Work out the fee and payouts on everything collected, then take off what already went out.
    insert into app.draws (partner_id, id, period, gross_minor, fee_minor, method, ref, paid_at,
      short_reason)
    values (p.id, event_id, in_period, collected - gross_before,
      app.fee_on(p, collected) - fee_before, event ->> 'method', event ->> 'ref', at,
      case when is_short then event ->> 'shortReason' end);
    net_left := collected - app.fee_on(p, collected);
    select sum(s.halves) into halves_left from app.slot_shares s
      where s.partner_id = p.id and s.position = in_period;
    for share in
      select s.member_id, s.halves, row_number() over (order by s.ord) as ord
      from app.slot_shares s where s.partner_id = p.id and s.position = in_period order by s.ord
    loop
      -- Rounded up, so an odd cent goes to the first owner.
      amount := (net_left * share.halves + halves_left - 1) / halves_left;
      net_left := net_left - amount;
      halves_left := halves_left - share.halves;
      insert into app.draw_payouts (partner_id, draw_id, ord, member_id, amount_minor)
        select p.id, event_id, share.ord, share.member_id, amount - coalesce(sum(o.amount_minor), 0)
        from app.draw_payouts o
        join app.draws d on d.partner_id = o.partner_id and d.id = o.draw_id
        where o.partner_id = p.id and o.member_id = share.member_id and d.period = in_period
          and not app.is_reversed(p.id, d.id);
    end loop;

  elsif type = 'reverse-draw' then
    if not exists (select from app.draws d where d.partner_id = p.id and d.id = draw) then
      perform app.refuse('DRAW_NOT_FOUND', 'drawId');
    end if;
    if app.is_reversed(p.id, draw) then perform app.refuse('ALREADY_REVERSED', 'drawId'); end if;
    insert into app.reversals (partner_id, id, target_id, reason, at)
      values (p.id, event_id, draw, event ->> 'reason', at);

  else
    select * into payout from app.draw_payouts o
      where o.partner_id = p.id and o.draw_id = draw and o.member_id = event ->> 'memberId';
    if not found then perform app.refuse('DRAW_NOT_FOUND', 'drawId'); end if;
    if app.is_reversed(p.id, draw) then perform app.refuse('ALREADY_REVERSED', 'drawId'); end if;
    if payout.acknowledged_at is not null then
      perform app.refuse('ALREADY_ACKNOWLEDGED', 'drawId');
    end if;
    update app.draw_payouts o
      set acknowledged_at = case type when 'acknowledge-draw' then at end,
        problem = case type when 'dispute-draw' then event ->> 'reason' else o.problem end
      where o.partner_id = p.id and o.draw_id = draw and o.member_id = payout.member_id;
  end if;
end $$;

create function app.swap_event(
  p app.partners, actor jsonb, event_id text, event jsonb
) returns void
language plpgsql set search_path = '' as $$
declare
  type text := event ->> 'type';
  member text := event ->> 'memberId';
  mine bigint := app.whole(event -> 'slots' -> 0);
  theirs bigint := app.whole(event -> 'slots' -> 1);
  swap app.swaps;
  pair int[];
begin
  if type = 'request-swap' then
    if mine is null or mine not between 1 and p.n_hands then
      perform app.refuse('SLOT_NOT_FOUND', 'slot-' || (event -> 'slots' ->> 0));
    end if;
    if theirs is null or theirs not between 1 and p.n_hands then
      perform app.refuse('SLOT_NOT_FOUND', 'slot-' || (event -> 'slots' ->> 1));
    end if;
    if not app.owns(p.id, member, array[mine::int]) then
      perform app.refuse('NOT_ALLOWED', 'slots');
    end if;
    if mine = theirs then perform app.refuse('SLOT_TAKEN', 'slots'); end if;
    if app.has_drawn(p.id, mine) or app.has_drawn(p.id, theirs) then
      perform app.refuse('SLOT_ALREADY_DRAWN', 'slots');
    end if;
    insert into app.swaps (partner_id, id, slot_a, slot_b, requested_by, reason, agreed_by)
      values (p.id, event_id, mine, theirs, member, event ->> 'reason', array[member]);
    return;
  end if;

  select * into swap from app.swaps s where s.partner_id = p.id and s.id = event ->> 'swapId';
  if not found then perform app.refuse('SWAP_NOT_FOUND', 'swapId'); end if;
  if swap.status <> 'open' then perform app.refuse('SWAP_CLOSED', 'swapId'); end if;
  pair := array[swap.slot_a, swap.slot_b];

  case type
  when 'agree-swap' then
    if not app.owns(p.id, member, pair) then perform app.refuse('NOT_ALLOWED', 'swapId'); end if;
    update app.swaps s set agreed_by = s.agreed_by || member
      where s.partner_id = p.id and s.id = swap.id and member <> all (s.agreed_by);

  when 'decline-swap' then
    if actor ->> 'role' <> 'banker' and not (
      actor ->> 'role' = 'member' and app.owns(p.id, actor ->> 'memberId', pair)
    ) then
      perform app.refuse('NOT_ALLOWED', 'swapId');
    end if;
    update app.swaps s set status = 'declined' where s.partner_id = p.id and s.id = swap.id;

  when 'approve-swap' then
    if app.has_drawn(p.id, swap.slot_a) or app.has_drawn(p.id, swap.slot_b) then
      perform app.refuse('SLOT_ALREADY_DRAWN', 'swapId');
    end if;
    -- Everyone who holds part of either slot has to agree (BR-6), including after a replacement.
    if exists (
      select from app.slot_shares s
      where s.partner_id = p.id and s.position = any (pair) and s.member_id <> all (swap.agreed_by)
    ) then
      perform app.refuse('SWAP_NOT_AGREED', 'swapId');
    end if;
    if p.last_drawer_exempt and p.n_hands = any (pair)
      and exists (select from app.live_throws(p.id) x where x.period = p.n_hands)
    then
      perform app.refuse('SWAP_CLOSED', 'swapId');
    end if;
    update app.swaps s set status = 'approved' where s.partner_id = p.id and s.id = swap.id;
    update app.slot_shares s
      set position = case s.position when swap.slot_a then swap.slot_b else swap.slot_a end
      where s.partner_id = p.id and s.position = any (pair);
  end case;
end $$;

create function app.replace_member(p app.partners, event jsonb, at timestamptz) returns void
language plpgsql set search_path = '' as $$
declare
  old app.members;
  m app.members;
  current int := app.current_period(p, app.jamaica_date(at));
begin
  select * into old from app.members x
    where x.partner_id = p.id and x.id = event ->> 'oldMemberId';
  if not found or old.status = 'replaced' then
    perform app.refuse('MEMBER_NOT_FOUND', 'oldMemberId');
  end if;
  if old.is_banker then perform app.refuse('CANNOT_REMOVE_BANKER', 'oldMemberId'); end if;
  if exists (
    select from app.slot_shares s where s.partner_id = p.id and s.member_id = old.id
      and app.has_drawn(p.id, s.position)
  ) then
    perform app.refuse('MEMBER_HAS_DRAWN', 'oldMemberId');
  end if;

  -- The new member starts this month, or next month if this month's hand is already in.
  if exists (
    select from app.live_throws(p.id) x where x.member_id = old.id and x.period = current
  ) then
    current := current + 1;
  end if;
  m.from_period := greatest(old.from_period, current);
  -- Otherwise they would collect a pot without ever throwing a hand.
  if m.from_period > p.n_hands then perform app.refuse('NOTHING_OWED', 'oldMemberId'); end if;

  m.partner_id := p.id;
  m.id := event ->> 'memberId';
  m.halves := old.halves;
  m.has_app := (event ->> 'hasApp')::boolean;
  m.is_banker := false;
  m.status := 'active';
  m.added_by := 'banker';
  m := app.add_member(m, event - 'preferredPeriod', at);
  update app.members x set status = 'replaced', to_period = m.from_period - 1
    where x.partner_id = p.id and x.id = old.id;
  update app.slot_shares s set member_id = m.id where s.partner_id = p.id and s.member_id = old.id;
end $$;

-- The log is visible to everyone, so it copies named fields only. Phone numbers never reach it.
create function app.log_entry(
  partner uuid, actor jsonb, event_id text, event jsonb, at timestamptz
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  type text := event ->> 'type';
  about jsonb := jsonb_strip_nulls(jsonb_build_object(
    'memberId', event ->> 'memberId',
    'period', app.whole(event -> 'period'),
    'reason', event ->> 'reason',
    'seed', app.whole(event -> 'seed')
  ));
begin
  if type in ('move-slot', 'pair-halves') then
    about := about || jsonb_build_object('slots', jsonb_build_array(event -> 'from', event -> 'to'));
  elsif type = 'request-swap' then
    about := about || jsonb_build_object('slots', event -> 'slots');
  elsif type in ('record-throw', 'confirm-throw', 'reject-throw', 'reverse-throw') then
    select about || jsonb_build_object('memberId', t.member_id, 'period', t.period,
        'amountMinor', t.amount_minor) into about
      from app.throws t
      where t.partner_id = partner and t.id = coalesce(event ->> 'throwId', event_id);
  elsif type in ('pay-draw', 'acknowledge-draw', 'dispute-draw', 'reverse-draw') then
    select about || jsonb_build_object('period', d.period, 'amountMinor', d.gross_minor)
        || case when type = 'pay-draw' and d.short_reason is not null
          then jsonb_build_object('reason', d.short_reason) else '{}' end
      into about from app.draws d
      where d.partner_id = partner and d.id = coalesce(event ->> 'drawId', event_id);
  elsif type in ('agree-swap', 'decline-swap', 'approve-swap') then
    select about || jsonb_build_object('slots', jsonb_build_array(s.slot_a, s.slot_b)) into about
      from app.swaps s where s.partner_id = partner and s.id = event ->> 'swapId';
  end if;
  return about || jsonb_build_object('id', event_id, 'at', app.instant(at), 'by', actor, 'type', type);
end $$;

-- Adds to the end of the partner's record. Needs the partner's row locked.
create function app.record(partner uuid, entry jsonb, in_log boolean) returns void
language sql set search_path = '' as $$
  insert into app.audit_events (partner_id, seq, id, entry, in_log, prev_hash, hash)
  select partner, coalesce(last.seq, 0) + 1, entry ->> 'id', entry, in_log, last.hash,
    sha256(coalesce(last.hash, '') || convert_to(partner::text || entry::text, 'UTF8'))
  from (select 1) as one
  left join (
    select a.seq, a.hash from app.audit_events a where a.partner_id = partner
    order by a.seq desc limit 1
  ) as last on true
$$;

-- The first row of a partner's record that doesn't follow from the one before, or null.
create function app.broken_link(partner uuid) returns int
language sql stable set search_path = '' as $$
  select min(x.seq) from (
    select a.*, lag(a.hash) over (order by a.seq) as before,
      row_number() over (order by a.seq) as place
    from app.audit_events a where a.partner_id = partner
  ) as x
  where x.seq <> x.place or x.prev_hash is distinct from x.before
    or x.hash <> sha256(coalesce(x.before, '')
      || convert_to(partner::text || x.entry::text, 'UTF8'))
$$;

-- Applies one event, or refuses and leaves everything as it was. Returns false if the event was
-- already recorded, so sending it again after a dropped connection does nothing (NFR-33).
create function app.apply_event(
  partner uuid, actor jsonb, event_id text, event jsonb, at timestamptz
) returns boolean
language plpgsql set search_path = '' as $$
declare
  type text := event ->> 'type';
  p app.partners;
  rule app.event_rules;
begin
  -- One event at a time for each partner.
  select * into strict p from app.partners x where x.id = partner for update;
  if exists (select from app.audit_events a where a.partner_id = p.id and a.id = event_id) then
    return false;
  end if;
  select * into rule from app.event_rules r where r.type = event ->> 'type';
  if not found then
    raise exception 'unknown event' using errcode = 'invalid_parameter_value';
  end if;
  if not app.may_do(p.id, rule.who, actor, event) then perform app.refuse('NOT_ALLOWED', 'by'); end if;
  if p.status <> all (rule.statuses) then perform app.refuse('WRONG_STATUS', 'status'); end if;
  if type in ('trust-member', 'cancel', 'reject-throw', 'reverse-throw', 'dispute-draw',
      'reverse-draw', 'request-swap', 'mark-default', 'replace-member', 'pause')
    and app.is_blank(event ->> 'reason')
  then
    perform app.refuse('REASON_REQUIRED', 'reason');
  end if;
  perform app.check_lengths(event);

  case
  when type in ('record-throw', 'confirm-throw', 'reject-throw', 'reverse-throw') then
    perform app.throw_event(p, actor, event_id, event, at);
  when type in ('pay-draw', 'acknowledge-draw', 'dispute-draw', 'reverse-draw') then
    perform app.draw_event(p, event_id, event, at);
  when type in ('request-swap', 'agree-swap', 'decline-swap', 'approve-swap') then
    perform app.swap_event(p, actor, event_id, event);
  when type = 'mark-default' then
    update app.members m set status = 'defaulted'
      where m.partner_id = p.id and m.id = event ->> 'memberId' and m.status = 'active';
    if not found then perform app.refuse('MEMBER_NOT_FOUND', 'memberId'); end if;
  when type = 'replace-member' then
    perform app.replace_member(p, event, at);
  when type = 'pause' then
    update app.partners x set status = 'paused' where x.id = p.id;
  when type = 'resume' then
    update app.partners x set status = 'active' where x.id = p.id;
  else
    perform app.setup_event(p, event, at);
  end case;

  -- Finished once every slot has drawn. Reversing a draw opens the partner again.
  update app.partners x set status = settled.status
    from (
      select case when count(distinct d.period) = p.n_hands then 'completed' else 'active' end
        as status
      from app.draws d where d.partner_id = p.id and not app.is_reversed(p.id, d.id)
    ) as settled
    where x.id = p.id and x.status in ('active', 'completed') and x.status <> settled.status;

  perform app.record(p.id, app.log_entry(p.id, actor, event_id, event, at), true);
  return true;
end $$;

-- What a phone is sent -----------------------------------------------------------------------

create function app.terms_json(p app.partners) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'name', p.name, 'currency', p.currency, 'handMinor', p.hand_minor, 'nHands', p.n_hands,
    'startDate', app.day(p.start_date), 'dueDay', p.due_day, 'drawDay', p.draw_day,
    'graceDays', p.grace_days,
    'fee', jsonb_strip_nulls(jsonb_build_object('kind', p.fee_kind,
      'amountMinor', case p.fee_kind when 'fixed' then p.fee_value end,
      'basisPoints', case p.fee_kind when 'percent' then p.fee_value end)),
    'drawMethod', p.draw_method, 'lockedSlots', p.locked_slots,
    'lastDrawerExempt', p.last_drawer_exempt, 'defaultAfterDays', p.default_after_days)
$$;

-- The partner as one viewer may see it. viewer null is the banker, who sees everything. Members
-- never get anyone else's phone number or references, and someone still waiting to be approved
-- sees only the banker and themselves.
create function app.partner_json(p app.partners, viewer text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  waiting boolean := viewer is not null and not exists (
    select from app.members m where m.partner_id = p.id and m.id = viewer and m.status <> 'requested'
  );
begin
  return jsonb_build_object(
    'status', p.status,
    'terms', app.terms_json(p),
    'members', (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', m.id, 'name', m.name,
          'phone', case when viewer is null or m.id = viewer then m.phone end,
          'halves', m.halves, 'hasApp', m.has_app, 'isBanker', m.is_banker, 'status', m.status,
          'addedBy', m.added_by, 'joinedAt', app.instant(m.joined_at),
          'partnersCompleted', m.partners_completed, 'trustedByBanker', m.trusted_by_banker,
          'preferredPeriod', m.preferred_period,
          'termsAcceptedAt', app.instant(m.terms_accepted_at), 'fromPeriod', m.from_period
        )) || jsonb_build_object('toPeriod', m.to_period) order by m.seq)
      from app.members m
      where m.partner_id = p.id and case
        when viewer is null then true
        when waiting then m.is_banker or m.id = viewer
        else m.status <> 'requested'
      end
    ),
    'slots', (
      select jsonb_agg(jsonb_build_object('position', n, 'shares', coalesce((
          select jsonb_agg(jsonb_build_object('memberId', s.member_id, 'halves', s.halves)
            order by s.ord)
          from app.slot_shares s where s.partner_id = p.id and s.position = n and not waiting
        ), '[]')) order by n)
      from generate_series(1, p.n_hands) as n
    ),
    'throws', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', t.id, 'memberId', t.member_id, 'period', t.period, 'amountMinor', t.amount_minor,
          'method', t.method, 'paidOn', app.day(t.paid_on),
          'ref', case when viewer is null or t.member_id = viewer then t.ref end,
          'enteredBy', t.entered_by, 'status', t.status, 'decidedAt', app.instant(t.decided_at),
          'reason', t.reason)) order by t.seq)
      from app.throws t where t.partner_id = p.id and not waiting
    ), '[]'),
    'draws', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', d.id, 'period', d.period, 'grossMinor', d.gross_minor, 'feeMinor', d.fee_minor,
          'payouts', coalesce((
            select jsonb_agg(jsonb_build_object('memberId', o.member_id,
                'amountMinor', o.amount_minor, 'acknowledgedAt', app.instant(o.acknowledged_at),
                'problem', o.problem) order by o.ord)
            from app.draw_payouts o where o.partner_id = p.id and o.draw_id = d.id
          ), '[]'),
          'method', d.method,
          'ref', case when viewer is null or exists (
            select from app.draw_payouts o
            where o.partner_id = p.id and o.draw_id = d.id and o.member_id = viewer
          ) then d.ref end,
          'paidAt', app.instant(d.paid_at), 'shortReason', d.short_reason)) order by d.seq)
      from app.draws d where d.partner_id = p.id and not waiting
    ), '[]'),
    'reversals', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'targetId', r.target_id, 'reason', r.reason,
        'at', app.instant(r.at)) order by r.seq)
      from app.reversals r where r.partner_id = p.id and not waiting
    ), '[]'),
    'swaps', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id,
        'slots', jsonb_build_array(s.slot_a, s.slot_b), 'requestedBy', s.requested_by,
        'reason', s.reason, 'agreedBy', to_jsonb(s.agreed_by), 'status', s.status) order by s.seq)
      from app.swaps s where s.partner_id = p.id and not waiting
    ), '[]'),
    'log', coalesce((
      select jsonb_agg(a.entry order by a.seq)
      from app.audit_events a
      where a.partner_id = p.id and a.in_log and not waiting
        and (viewer is null or a.entry ->> 'type' <> 'request-join')
    ), '[]')
  );
end $$;
