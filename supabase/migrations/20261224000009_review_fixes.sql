-- Fixes from the code review. Earlier files are already applied, so they can't change.

-- Reminders ----------------------------------------------------------------------------------

-- As before, but the next period counts too. When the due day comes just after the draw, it is the
-- only one still ahead three days before.
create or replace function app.notices_for(p app.partners, at timestamptz)
returns table (who text, kind text, key text, period int, amount_minor bigint, day date, count int)
language sql stable set search_path = '' as $$
  with now as (
    select app.jamaica_date(at) as today, app.current_period(p, app.jamaica_date(at)) as current
  ),
  periods as (
    select n as period, app.due_date(p, n) as due, app.draw_date(p, n) as draw
    from now, generate_series(1, least(now.current + 1, p.n_hands)) as n
    where p.status in ('active', 'completed')
  ),
  owed as (
    select m.id, x.period, x.due, app.unpaid_minor(p, m, x.period) as amount
    from periods x join app.members m on m.partner_id = p.id and m.status <> 'requested'
    where x.due between (select today - p.grace_days - 7 from now) and (select today + 3 from now)
  )
  select o.id, k.kind, k.kind || ':' || o.period || ':' || o.id, o.period, o.amount, o.due, null::int
  from owed o cross join now
  cross join lateral (select case
    when now.today < o.due then 'throw-soon'
    when now.today = o.due then 'throw-today'
    when now.today <= o.due + p.grace_days then 'throw-grace'
    else 'throw-late'
  end as kind) as k
  where o.amount > 0
  union all
  select null, 'members-late', 'members-late:' || o.period, o.period, sum(o.amount)::bigint, o.due,
    count(*)::int
  from owed o cross join now
  where o.amount > 0 and now.today > o.due + p.grace_days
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

-- As before, but each phone is marked by itself, so one that couldn't be reached can be tried again
-- without repeating it on the others. A phone that is both member and banker gets each thing once.
create or replace function public.take_notices(p_most int default 500) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  answer jsonb;
begin
  if extract(hour from at at time zone 'UTC' - interval '5 hours') not between 8 and 20 then
    return '[]'::jsonb;
  end if;
  -- One run at a time, or two could send the same thing.
  perform pg_advisory_xact_lock(hashtextextended('take_notices', 4));
  with phones as (
    select x.*, c.member_id as reader
    from app.push x join app.member_codes c
      on c.partner_id = x.partner_id and c.code_hash = x.code_hash and not c.retired
    union all
    select x.*, null
    from app.push x join app.partners p on p.id = x.partner_id and p.banker_key_hash = x.code_hash
  ),
  each_phone as (
    select distinct on (p.id, n.key, h.endpoint)
      p.id, p.partner_code, p.name, n.who, n.kind, n.period, n.amount_minor, n.day, n.count,
      n.key || '#' || md5(h.endpoint) as mark, h.endpoint, h.p256dh, h.auth
    from app.partners p
    cross join lateral app.notices_for(p, at) as n
    join phones h on h.partner_id = p.id and (
      h.reader is not distinct from n.who
      -- The banker has a hand too.
      or h.reader is null and n.who = (
        select m.id from app.members m where m.partner_id = p.id and m.is_banker
      ))
    where exists (select from phones o where o.partner_id = p.id)
    order by p.id, n.key, h.endpoint
  ),
  due as (
    select d.* from each_phone d
    where not exists (
      select from app.notices s where s.partner_id = d.id and s.key = d.mark
    )
    order by d.id, d.mark limit p_most
  ),
  marked as (
    insert into app.notices (partner_id, key, sent_at) select d.id, d.mark, at from due d
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'key', d.mark, 'kind', d.kind, 'partnerCode', d.partner_code, 'partner', d.name,
      'period', d.period, 'amountMinor', d.amount_minor, 'day', app.day(d.day), 'count', d.count,
      'isBanker', d.who is null,
      'address', jsonb_build_object('endpoint', d.endpoint,
        'keys', jsonb_build_object('p256dh', d.p256dh, 'auth', d.auth))))), '[]')
    into answer from due d;
  return answer;
end $$;

-- Puts back what couldn't be sent, so the next run tries again while it still matters.
create function public.return_notices(p_notices jsonb) returns void
language sql security definer set search_path = '' as $$
  delete from app.notices s
    using jsonb_array_elements(p_notices) as x, app.partners p
    where p.partner_code = x ->> 'partnerCode' and s.partner_id = p.id and s.key = x ->> 'key'
$$;

-- As before, but a phone can hold a member code and the banker key, and hears about both. Turning
-- reminders off stops everything for this partner on that phone.
create or replace function public.set_push(
  p_device text, p_partner_code text, p_address jsonb,
  p_member_code text default null, p_banker_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who record;
  turning_on boolean := coalesce(jsonb_typeof(p_address) = 'object', false);
begin
  select * into who
    from app.sign_in(p_device, p_partner_code, p_member_code, p_banker_key, app.clock());
  if who.refusal is not null then return who.refusal; end if;
  delete from app.push x where x.partner_id = (who.p).id and x.device_hash = who.device_hash
    and (not turning_on or x.code_hash = who.code_hash);
  if turning_on then
    insert into app.push values ((who.p).id, who.code_hash, who.device_hash,
      p_address ->> 'endpoint', p_address -> 'keys' ->> 'p256dh', p_address -> 'keys' ->> 'auth');
  end if;
  return jsonb_build_object('on', turning_on);
end $$;

-- A code or key that stops working takes its reminder addresses with it.
create function app.forget_code_phones() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from app.push x where x.partner_id = new.partner_id and x.code_hash = new.code_hash;
  return null;
end $$;
create trigger code_retired after update of retired on app.member_codes
  for each row when (new.retired and not old.retired) execute function app.forget_code_phones();

create function app.forget_key_phones() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from app.push x where x.partner_id = new.id and x.code_hash = old.banker_key_hash;
  return null;
end $$;
create trigger key_replaced after update of banker_key_hash on app.partners
  for each row when (old.banker_key_hash <> new.banker_key_hash)
  execute function app.forget_key_phones();

-- The banker key -----------------------------------------------------------------------------

-- As before, but the key is checked again once nothing else can replace it, and everyone sees in
-- the log that a spare was made.
create or replace function public.make_spare_key(
  p_device text, p_partner_code text, p_id text,
  p_member_code text default null, p_banker_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  who record;
  p app.partners;
  key text;
begin
  perform app.check_ids(p_id);
  select * into who from app.sign_in(p_device, p_partner_code, p_member_code, p_banker_key, at);
  if who.refusal is not null then return who.refusal; end if;
  if who.viewer is not null then return app.failure('NOT_ALLOWED', 'by'); end if;
  select * into p from app.partners x where x.id = (who.p).id for update;
  if p.banker_key_hash <> who.code_hash then return app.failure('CODE_RESET', 'bankerKey'); end if;
  key := app.earlier_code(p_device, p_id);
  if key is null then
    key := app.random_code(12);
    insert into app.old_keys select s.partner_id, s.key_hash from app.spare_keys s
      where s.partner_id = p.id on conflict do nothing;
    insert into app.spare_keys values (p.id, extensions.crypt(key, p.code_salt))
      on conflict (partner_id) do update set key_hash = excluded.key_hash;
    perform app.keep_request(p_device, p_id, p.id, key);
    perform app.note_key(p.id, 'make-spare-key', who.actor, at);
  end if;
  return jsonb_build_object('spareKey', key, 'board', app.board_json(p.id, null));
end $$;

-- As before, but strangers can't use up the places. The oldest request nobody has approved makes
-- way for a new one, and one connection can ask five times an hour.
create or replace function public.ask_for_key(p_device text, p_partner_code text, p_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  asker bytea := app.peppered('key request', p_device || ' ' || p_id);
  found_partner record;
  p app.partners;
  r app.key_requests;
  refusal jsonb;
  b bytea;
begin
  perform app.check_ids(p_device, p_id);
  select * into found_partner from app.find_partner(p_partner_code, at);
  if found_partner.refusal is not null then return found_partner.refusal; end if;
  p := found_partner.p;
  perform from app.partners x where x.id = p.id for update;
  select * into r from app.open_key_requests(p.id, at) x where x.asked_by = asker;
  if found then return app.key_progress(r); end if;
  if (select count(*) from app.may_approve(p.id)) < 2 then
    return app.failure('TOO_FEW_MEMBERS', 'partnerCode');
  end if;
  refusal := app.too_busy('key request', 5, '1 hour', 'partnerCode', at);
  if refusal is not null then return refusal; end if;
  delete from app.key_requests x
    where x.partner_id = p.id and x.asked_at <= at - interval '3 days';
  if (select count(*) from app.key_requests x where x.partner_id = p.id) >= 5 then
    delete from app.key_requests x where x.partner_id = p.id and x.seq = (
      select min(o.seq) from app.key_requests o
      where o.partner_id = p.id and cardinality(app.approvals(o)) = 0
    );
    if not found then return app.failure('TOO_MANY_KEY_REQUESTS', 'partnerCode'); end if;
  end if;
  loop
    b := extensions.gen_random_bytes(2);
    r.number := lpad(((get_byte(b, 0) * 256 + get_byte(b, 1)) % 10000)::text, 4, '0');
    exit when not exists (
      select from app.key_requests x where x.partner_id = p.id and x.number = r.number
    );
  end loop;
  insert into app.key_requests (partner_id, asked_by, number, asked_at)
    values (p.id, asker, r.number, at) returning * into r;
  perform app.count_attempt('key request', app.network(), at);
  return app.key_progress(r);
end $$;

revoke all on all functions in schema app from public, anon, authenticated, service_role;
revoke all on function public.return_notices from public, anon, authenticated, service_role;
grant execute on function public.return_notices to service_role;
