-- Reminders sent to phones (FR-40, FR-42, FR-43). Every ten minutes the database wakes the
-- send-reminders function, which asks take_notices what is due and sends it. Nothing is sent until
-- the two secrets at the end of this file are set, so other copies of the database stay quiet.

create table app.push (
  partner_id uuid not null references app.partners,
  -- The code or key it was turned on with. When that stops working, so do the reminders.
  code_hash text not null,
  device_hash bytea not null,
  -- Only the companies that run phones' notifications, so nobody can point this at another server.
  endpoint text not null check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}=?$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}={0,2}$'),
  primary key (partner_id, code_hash, device_hash)
);
create index push_endpoint on app.push (endpoint);

-- What has been sent, so nothing is sent twice.
create table app.notices (
  partner_id uuid not null references app.partners,
  key text not null,
  sent_at timestamptz not null,
  primary key (partner_id, key)
);

alter table app.push enable row level security;
alter table app.notices enable row level security;

-- The due day in the draw's month, or in the month before if it falls after the draw.
create function app.due_date(p app.partners, period int) returns date
language sql immutable set search_path = '' as $$
  select case when same_month <= app.draw_date(p, period) then same_month
    else app.day_in_month(app.first_draw_month(p) + period - 2, p.due_day) end
  from (select app.day_in_month(app.first_draw_month(p) + period - 1, p.due_day) as same_month)
    as due
$$;

create function app.unpaid_minor(p app.partners, m app.members, in_period int) returns bigint
language sql stable set search_path = '' as $$
  select app.due_minor(p, m, in_period) - coalesce((
    select sum(t.amount_minor) from app.live_throws(p.id) t
    where t.member_id = m.id and t.period = in_period
  ), 0)::bigint
$$;

-- Everything worth telling someone in one partner today. "who" is a member, or null for the
-- banker. Each has a window of days, so a missed run is caught up and an old one is let go.
create function app.notices_for(p app.partners, at timestamptz)
returns table (who text, kind text, key text, period int, amount_minor bigint, day date, count int)
language sql stable set search_path = '' as $$
  with now as (
    select app.jamaica_date(at) as today, app.current_period(p, app.jamaica_date(at)) as current
  ),
  periods as (
    select n as period, app.due_date(p, n) as due, app.draw_date(p, n) as draw
    from now, generate_series(1, now.current) as n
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

-- Someone whose name is deleted isn't sent anything any more. Names never change otherwise.
create function app.forget_phones() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from app.push x using app.member_codes c
    where x.partner_id = new.partner_id and c.partner_id = new.partner_id
      and c.member_id = new.id and c.code_hash = x.code_hash;
  return null;
end $$;
create trigger name_deleted after update of name on app.members
  for each row when (old.name <> new.name) execute function app.forget_phones();

-- What to send now, and marks it as sent. Only between 8 am and 9 pm in Jamaica. Someone with two
-- phones gets it on both. A few run at once, so nothing waits on one slow partner (NFR-42).
create function public.take_notices(p_most int default 500) returns jsonb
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
  due as (
    select p.id, p.partner_code, p.name, n.*, h.endpoint, h.p256dh, h.auth
    from app.partners p
    cross join lateral app.notices_for(p, at) as n
    join phones h on h.partner_id = p.id and (
      h.reader is not distinct from n.who
      -- The banker has a hand too.
      or h.reader is null and n.who = (
        select m.id from app.members m where m.partner_id = p.id and m.is_banker
      ))
    where exists (select from phones o where o.partner_id = p.id)
      and not exists (
        select from app.notices s where s.partner_id = p.id and s.key = n.key
      )
    -- With ties, so someone's second phone is never cut off from the first.
    order by p.id, n.key fetch first p_most rows with ties
  ),
  marked as (
    insert into app.notices (partner_id, key, sent_at)
      select distinct d.id, d.key, at from due d
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'kind', d.kind, 'partnerCode', d.partner_code, 'partner', d.name, 'period', d.period,
      'amountMinor', d.amount_minor, 'day', app.day(d.day), 'count', d.count,
      'isBanker', d.who is null,
      'address', jsonb_build_object('endpoint', d.endpoint,
        'keys', jsonb_build_object('p256dh', d.p256dh, 'auth', d.auth))))), '[]')
    into answer from due d;
  return answer;
end $$;

-- Forgets phones that turned reminders off in their own settings.
create function public.drop_push(p_endpoints text[]) returns void
language sql security definer set search_path = '' as $$
  delete from app.push x where x.endpoint = any (p_endpoints)
$$;

create function public.set_push(
  p_device text, p_partner_code text, p_address jsonb,
  p_member_code text default null, p_banker_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who record;
  turning_on boolean := jsonb_typeof(p_address) = 'object';
begin
  select * into who
    from app.sign_in(p_device, p_partner_code, p_member_code, p_banker_key, app.clock());
  if who.refusal is not null then return who.refusal; end if;
  delete from app.push x where x.partner_id = (who.p).id and x.device_hash = who.device_hash;
  if turning_on then
    insert into app.push values ((who.p).id, who.code_hash, who.device_hash,
      p_address ->> 'endpoint', p_address -> 'keys' ->> 'p256dh', p_address -> 'keys' ->> 'auth');
  end if;
  return jsonb_build_object('on', coalesce(turning_on, false));
end $$;

-- The timer. It reads the address and a password from the vault, which is encrypted. Set them with
-- "npm run reminders:setup". Without them, or with nobody to remind, it does nothing.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create function app.wake_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  address text;
  password text;
begin
  select s.decrypted_secret into address
    from vault.decrypted_secrets s where s.name = 'reminders_url';
  select s.decrypted_secret into password
    from vault.decrypted_secrets s where s.name = 'reminders_password';
  if address is null or password is null or not exists (select from app.push) then return; end if;
  perform net.http_post(url := address, body := '{}'::jsonb, timeout_milliseconds := 60000,
    headers := jsonb_build_object('content-type', 'application/json',
      'x-reminders-password', password));
end $$;

select cron.schedule('send-reminders', '*/10 * * * *', 'select app.wake_reminders()');
-- The timer's own log would otherwise grow for ever.
select cron.schedule('tidy-timer-log', '17 8 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);

revoke all on all tables in schema app from public, anon, authenticated, service_role;
revoke all on all functions in schema app from public, anon, authenticated, service_role;
revoke all on function public.take_notices, public.drop_push, public.set_push
  from public, anon, authenticated, service_role;
grant execute on function public.set_push to anon;
-- Only the server's own function, never a phone.
grant execute on function public.take_notices, public.drop_push to service_role;
