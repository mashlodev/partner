-- Lets the banker change a partner that has started: its name, its days from next month on, and
-- the details of its members. Money, hands and past months stay as they are.

-- The days before each change, oldest first: [{"through", "dueDay", "drawDay", "graceDays"}].
-- "through" is the last period that ran on them. Null when nothing has changed.
alter table app.partners add column earlier_days jsonb;

insert into app.event_rules values
  ('change-terms', 'banker', '{active,paused}'),
  ('update-member', 'banker', '{draft,active,paused,completed}');

-- Dates --------------------------------------------------------------------------------------

-- The dueDay, drawDay or graceDays that a period runs on.
create function app.day_of(p app.partners, period int, field text) returns int
language sql immutable set search_path = '' as $$
  select coalesce(
    case when p.earlier_days is not null then (
      select (x.days ->> field)::int
      from jsonb_array_elements(p.earlier_days) with ordinality as x (days, ord)
      where period <= (x.days ->> 'through')::int order by x.ord limit 1
    ) end,
    case field when 'dueDay' then p.due_day when 'drawDay' then p.draw_day else p.grace_days end)
$$;

-- As before, but always from the first draw day, so a later change can't shift every month along.
create or replace function app.first_draw_month(p app.partners) returns int
language sql immutable set search_path = '' as $$
  select month + case when app.day_in_month(month, app.day_of(p, 1, 'drawDay')) < p.start_date
    then 1 else 0 end
  from (select (extract(year from p.start_date) * 12 + extract(month from p.start_date) - 1)::int
    as month) as start
$$;

create or replace function app.draw_date(p app.partners, period int) returns date
language sql immutable set search_path = '' as $$
  select app.day_in_month(app.first_draw_month(p) + period - 1, app.day_of(p, period, 'drawDay'))
$$;

create or replace function app.due_date(p app.partners, period int) returns date
language sql immutable set search_path = '' as $$
  select case when same_month <= app.draw_date(p, period) then same_month
    else app.day_in_month(app.first_draw_month(p) + period - 2, app.day_of(p, period, 'dueDay')) end
  from (select app.day_in_month(app.first_draw_month(p) + period - 1,
    app.day_of(p, period, 'dueDay')) as same_month) as due
$$;

-- As before, with the grace of each month.
create or replace function app.notices_for(p app.partners, at timestamptz)
returns table (who text, kind text, key text, period int, amount_minor bigint, day date, count int)
language sql stable set search_path = '' as $$
  with now as (
    select app.jamaica_date(at) as today, app.current_period(p, app.jamaica_date(at)) as current
  ),
  periods as (
    select n as period, app.due_date(p, n) as due, app.draw_date(p, n) as draw,
      app.day_of(p, n, 'graceDays') as grace
    from now, generate_series(1, least(now.current + 1, p.n_hands)) as n
    where p.status in ('active', 'completed')
  ),
  owed as (
    select m.id, x.period, x.due, x.grace, app.unpaid_minor(p, m, x.period) as amount
    from periods x join app.members m on m.partner_id = p.id and m.status <> 'requested'
    where x.due between (select today - x.grace - 7 from now) and (select today + 3 from now)
  )
  select o.id, k.kind, k.kind || ':' || o.period || ':' || o.id, o.period, o.amount, o.due, null::int
  from owed o cross join now
  cross join lateral (select case
    when now.today < o.due then 'throw-soon'
    when now.today = o.due then 'throw-today'
    when now.today <= o.due + o.grace then 'throw-grace'
    else 'throw-late'
  end as kind) as k
  where o.amount > 0
  union all
  select null, 'members-late', 'members-late:' || o.period, o.period, sum(o.amount)::bigint, o.due,
    count(*)::int
  from owed o cross join now
  where o.amount > 0 and now.today > o.due + o.grace
  group by o.period, o.due
  union all
  select s.member_id, 'draw-next', 'draw-next:' || x.period || ':' || s.member_id, x.period, null,
    x.draw, null
  from periods x join now on x.period = now.current and now.today <= x.draw
  join app.slot_shares s on s.partner_id = p.id and s.position = x.period
  where not app.has_drawn(p.id, x.period)
  union all
  select null, 'draw-today', 'draw-today:' || x.period, x.period, null, x.draw, null
  from periods x join now on now.today between x.draw and x.draw + 3
  where not app.has_drawn(p.id, x.period)
  union all
  select null, 'pot-complete', 'pot-complete:' || x.period, x.period, app.pot_minor(p, x.period),
    x.draw, null
  from periods x join now on x.period = now.current
  where not app.has_drawn(p.id, x.period) and app.pot_minor(p, x.period) = (
    select sum(t.amount_minor) from app.live_throws(p.id) t
    where t.period = x.period and t.status = 'confirmed'
  )
  union all
  select null, 'throw-waiting', 'throw-waiting:' || t.id, t.period, t.amount_minor, null, null
  from app.throws t
  where t.partner_id = p.id and t.status = 'pending' and p.status in ('active', 'completed')
    and not app.is_reversed(p.id, t.id)
  union all
  select a.who, 'key-request', 'key-request:' || r.seq || ':' || coalesce(a.who, 'banker'), null,
    null, null, null
  from app.open_key_requests(p.id, at) r
  cross join (select null as who union all select app.may_approve(p.id)) as a
$$;

create or replace function app.terms_json(p app.partners) returns jsonb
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
    || case when p.earlier_days is null then '{}'
      else jsonb_build_object('earlier', p.earlier_days) end
$$;

-- Changes ------------------------------------------------------------------------------------

-- Returns what the log adds: what changed, and the first month it counts for.
create function app.change_terms(p app.partners, event jsonb, at timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare
  new_name text := app.trimmed(event ->> 'name');
  due bigint := app.whole(event -> 'dueDay');
  draw bigint := app.whole(event -> 'drawDay');
  grace bigint := app.whole(event -> 'graceDays');
  next app.partners := p;
  through int := app.current_period(p, app.jamaica_date(at));
  now_days jsonb;
  new_days jsonb;
  has_new_days boolean;
begin
  if coalesce(new_name, '') = '' then perform app.refuse('NAME_REQUIRED', 'name'); end if;
  if due is null or due not between 1 and 31 then perform app.refuse('DAY_INVALID', 'dueDay'); end if;
  if draw is null or draw not between 1 and 31 then
    perform app.refuse('DAY_INVALID', 'drawDay');
  end if;
  if grace is null or grace not between 0 and 27 then
    perform app.refuse('GRACE_INVALID', 'graceDays');
  end if;

  has_new_days := (due, draw, grace) is distinct from (p.due_day, p.draw_day, p.grace_days);
  next.name := new_name;
  if has_new_days then
    if through = p.n_hands then perform app.refuse('NO_MONTHS_LEFT', 'dueDay'); end if;
    now_days := jsonb_build_object('dueDay', app.day_of(p, through, 'dueDay'),
      'drawDay', app.day_of(p, through, 'drawDay'), 'graceDays', app.day_of(p, through, 'graceDays'));
    new_days := jsonb_build_object('dueDay', due, 'drawDay', draw, 'graceDays', grace);
    next.due_day := due;
    next.draw_day := draw;
    next.grace_days := grace;
    select jsonb_agg(x.days order by x.ord) into next.earlier_days
      from jsonb_array_elements(p.earlier_days) with ordinality as x (days, ord)
      where (x.days ->> 'through')::int < through;
    -- Changing back before the new days begin leaves nothing to remember.
    if now_days <> new_days then
      next.earlier_days := coalesce(next.earlier_days, '[]')
        || jsonb_build_array(now_days || jsonb_build_object('through', through));
    end if;
    -- A month opens once the draw before it is over, so nobody could throw any sooner.
    if app.due_date(next, through + 1) <= app.draw_date(next, through) then
      perform app.refuse('DUE_DAY_TOO_SOON', 'dueDay');
    end if;
    -- They accepted the old days, so they need to see the new ones.
    update app.members x set terms_accepted_at = null where x.partner_id = p.id;
  elsif new_name = p.name then
    perform app.refuse('NOTHING_CHANGED', 'name');
  end if;
  update app.partners x set name = next.name, due_day = next.due_day, draw_day = next.draw_day,
    grace_days = next.grace_days, earlier_days = next.earlier_days where x.id = p.id;

  return jsonb_build_object('changes', (
      select coalesce(jsonb_agg(jsonb_build_object('field', c.field, 'from', c.was, 'to', c.now)
        order by c.ord), '[]')
      from (values
        (1, 'name', to_jsonb(p.name), to_jsonb(next.name)),
        (2, 'dueDay', to_jsonb(p.due_day), to_jsonb(next.due_day)),
        (3, 'drawDay', to_jsonb(p.draw_day), to_jsonb(next.draw_day)),
        (4, 'graceDays', to_jsonb(p.grace_days), to_jsonb(next.grace_days))
      ) as c (ord, field, was, now)
      where c.was <> c.now
    ))
    || case when has_new_days and next.earlier_days is not null then
      jsonb_build_object('period', (next.earlier_days -> -1 ->> 'through')::int + 1) else '{}' end;
end $$;

create function app.update_member(p app.partners, event jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  m app.members;
  new_name text := app.trimmed(event ->> 'name');
  new_phone text := event ->> 'phone';
  uses_app boolean;
begin
  -- Someone who left, or whose details were deleted, stays as they are.
  select * into m from app.members x
    where x.partner_id = p.id and x.id = event ->> 'memberId'
      and x.status in ('active', 'defaulted') and x.name !~ '^Former member [0-9]+$';
  if not found then perform app.refuse('MEMBER_NOT_FOUND', 'memberId'); end if;
  if coalesce(new_name, '') = '' then perform app.refuse('NAME_REQUIRED', 'name'); end if;
  -- Only ever turned on: without the app, the banker answers for them.
  uses_app := m.has_app or (event ->> 'hasApp')::boolean;
  if (new_name, new_phone, uses_app) is not distinct from (m.name, m.phone, m.has_app) then
    perform app.refuse('NOTHING_CHANGED', 'name');
  end if;
  update app.members x set name = new_name, phone = new_phone, has_app = uses_app
    where x.partner_id = p.id and x.id = m.id;
end $$;

-- As before, with the two new kinds of event.
create or replace function app.apply_event(
  partner uuid, actor jsonb, event_id text, event jsonb, at timestamptz
) returns boolean
language plpgsql set search_path = '' as $$
declare
  type text := event ->> 'type';
  p app.partners;
  rule app.event_rules;
  changed jsonb := '{}'::jsonb;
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
  when type in ('delete-phone', 'delete-name') then
    perform app.detail_event(p, event);
  when type = 'change-terms' then
    changed := app.change_terms(p, event, at);
  when type = 'update-member' then
    perform app.update_member(p, event);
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

  perform app.record(p.id, app.log_entry(p.id, actor, event_id, event, at) || changed, true);
  return true;
end $$;

revoke all on all functions in schema app from public, anon, authenticated, service_role;
