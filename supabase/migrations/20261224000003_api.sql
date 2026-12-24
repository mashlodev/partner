-- The seven functions a phone can call. Each checks the code or key itself. A refusal comes back
-- as {"error": {"code", "field", ...}} and not as a database error, because an error would undo
-- the count of wrong tries.

create function app.failure(code text, field text, more jsonb default '{}') returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('error', jsonb_build_object('code', code, 'field', field) || more)
$$;

-- Codes --------------------------------------------------------------------------------------

-- Letters and digits that can't be mistaken for each other: no 0, O, 1, I or L.
create function app.random_code(length int) returns text
language plpgsql volatile set search_path = '' as $$
declare
  code text := '';
  byte int;
begin
  while char_length(code) < length loop
    byte := get_byte(extensions.gen_random_bytes(1), 0);
    -- Bytes past the last whole multiple of 31 would favour the first few letters.
    if byte < 248 then
      code := code || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', byte % 31 + 1, 1);
    end if;
  end loop;
  return code;
end $$;

-- Opens with three letters from the partner's name, like OFC-4M8T for Office Partner.
create function app.new_partner_code(partner_name text) returns text
language plpgsql volatile set search_path = '' as $$
declare
  prefix text;
  code text;
begin
  select string_agg(letter, '' order by first_seen) into prefix from (
    select letter, min(ord) as first_seen
    from regexp_split_to_table(upper(normalize(partner_name, NFD)), '') with ordinality
      as letters (letter, ord)
    where letter ~ '^[ABCDEFGHJKMNOPQRSTUVWXYZ]$'
    group by letter order by first_seen limit 3
  ) as firsts;
  prefix := coalesce(prefix, '');
  while char_length(prefix) < 3 loop
    prefix := prefix || regexp_replace(app.random_code(1), '\d', 'X');
  end loop;
  loop
    code := prefix || app.random_code(4);
    exit when not exists (select from app.partners p where p.partner_code = code);
  end loop;
  return code;
end $$;

-- Gives a member a new code. Their old one stops working on every phone.
create function app.issue_code(p app.partners, member text, at timestamptz) returns text
language plpgsql set search_path = '' as $$
declare
  code text;
  hash text;
begin
  update app.member_codes c set retired = true where c.partner_id = p.id and c.member_id = member;
  loop
    code := app.random_code(6);
    hash := extensions.crypt(code, p.code_salt);
    exit when not exists (
      select from app.member_codes c where c.partner_id = p.id and c.code_hash = hash
    );
  end loop;
  insert into app.member_codes (partner_id, code_hash, member_id, issued_at)
    values (p.id, hash, member, at);
  return code;
end $$;

-- Phones and limits --------------------------------------------------------------------------

create function app.peppered(kind text, value text) returns bytea
language sql stable set search_path = '' as $$
  select extensions.hmac(convert_to(kind || ':' || value, 'UTF8'), pepper.secret, 'sha256')
  from app.pepper
$$;

create function app.check_ids(variadic ids text[]) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select from unnest(ids) as x (id) where id is null or char_length(id) not between 1 and 64)
  then
    raise exception 'an id is missing or too long' using errcode = 'invalid_parameter_value';
  end if;
end $$;

-- The caller's network address, hashed, or null outside the API.
create function app.network() returns bytea
language sql stable set search_path = '' as $$
  select app.peppered('network', coalesce(
    headers ->> 'cf-connecting-ip', split_part(headers ->> 'x-forwarded-for', ',', 1)))
  from (
    select nullif(current_setting('request.headers', true), '')::jsonb as headers
  ) as request
$$;

create function app.count_attempt(kind text, who bytea, at timestamptz) returns void
language sql set search_path = '' as $$
  delete from app.attempts a where a.at < count_attempt.at - interval '1 hour';
  insert into app.attempts (kind, who, at) select kind, who, at where who is not null;
$$;

-- When this caller may try again, or null if they haven't reached the limit.
create function app.wait_until(
  kind text, who bytea, most int, period interval, at timestamptz
) returns timestamptz
language sql stable set search_path = '' as $$
  select a.at + period from app.attempts a
  where a.kind = wait_until.kind and a.who = wait_until.who and a.at > wait_until.at - period
  order by a.at desc offset most - 1 limit 1
$$;

-- Many people can share one address on a mobile network, so these limits are loose.
create function app.too_busy(kind text, most int, period interval, field text, at timestamptz)
returns jsonb
language sql stable set search_path = '' as $$
  select app.failure('TOO_MANY_TRIES', field, jsonb_build_object('retryAt', app.instant(retry)))
  from app.wait_until(kind, app.network(), most, period, at) as retry
  where retry is not null
$$;

-- The partner with this code. Codes that don't exist are counted, to stop people searching.
create function app.find_partner(code text, at timestamptz, out p app.partners, out refusal jsonb)
language plpgsql set search_path = '' as $$
begin
  refusal := app.too_busy('partner code', 60, '10 minutes', 'partnerCode', at);
  if refusal is not null then return; end if;
  select * into p from app.partners x where x.partner_code = code;
  if not found then
    perform app.count_attempt('partner code', app.network(), at);
    refusal := app.failure('PARTNER_NOT_FOUND', 'partnerCode');
  end if;
end $$;

-- The one place codes are checked, so every way in shares the same limits (§3.1): 3 wrong in a row
-- and that phone waits 10 minutes; 20 in an hour and phones new to the partner wait. Phones that
-- already opened it carry on, or anyone could lock a whole partner out by guessing.
create function app.sign_in(
  device text, partner_code text, member_code text, banker_key text, at timestamptz,
  out p app.partners, out viewer text, out actor jsonb, out code_hash text, out device_hash bytea,
  out refusal jsonb
)
language plpgsql set search_path = '' as $$
declare
  is_banker boolean := banker_key is not null;
  field text := case when is_banker then 'bankerKey' else 'memberCode' end;
  guess app.guesses;
  issued app.member_codes;
  retry timestamptz;
  this_partner bytea;
  found_partner record;
begin
  perform app.check_ids(device);
  select * into found_partner from app.find_partner(partner_code, at);
  p := found_partner.p;
  refusal := found_partner.refusal;
  if refusal is not null then return; end if;
  device_hash := app.peppered('device', device);
  this_partner := convert_to(p.id::text, 'UTF8');

  if not exists (
    select from app.phones x
    where x.partner_id = p.id and x.device_hash = sign_in.device_hash and (
      x.code_hash = p.banker_key_hash or exists (
        select from app.member_codes c
        where c.partner_id = p.id and c.code_hash = x.code_hash and not c.retired
      ))
  ) then
    -- One new phone at a time, so guesses sent all at once are still counted one by one.
    perform pg_advisory_xact_lock(hashtextextended(p.id::text, 1));
    retry := app.wait_until('wrong code', this_partner, 20, '1 hour', at);
    if retry is not null then
      refusal := app.failure('TOO_MANY_TRIES', field, jsonb_build_object('retryAt', app.instant(retry)));
      return;
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p.id::text || encode(device_hash, 'hex'), 2));

  select * into guess from app.guesses g
    where g.partner_id = p.id and g.device_hash = sign_in.device_hash;
  if guess.locked_until > at then
    refusal := app.failure('TOO_MANY_TRIES', field,
      jsonb_build_object('retryAt', app.instant(guess.locked_until)));
    return;
  end if;

  code_hash := extensions.crypt(coalesce(banker_key, member_code, ''), p.code_salt);
  if is_banker then
    if code_hash = p.banker_key_hash then actor := '{"role": "banker"}'; end if;
  else
    select * into issued from app.member_codes c
      where c.partner_id = p.id and c.code_hash = sign_in.code_hash;
    if issued.retired then
      refusal := app.failure('CODE_RESET', field);
      return;
    end if;
    viewer := issued.member_id;
    actor := case when viewer is not null
      then jsonb_build_object('role', 'member', 'memberId', viewer) end;
  end if;

  if actor is not null then
    delete from app.guesses g where g.partner_id = p.id and g.device_hash = sign_in.device_hash;
    return;
  end if;

  perform app.count_attempt('wrong code', this_partner, at);
  guess.wrong := case when guess.locked_until is null then coalesce(guess.wrong, 0) else 0 end + 1;
  guess.locked_until := case when guess.wrong >= 3 then at + interval '10 minutes' end;
  insert into app.guesses (partner_id, device_hash, wrong, locked_until)
    values (p.id, sign_in.device_hash, guess.wrong, guess.locked_until)
    on conflict on constraint guesses_pkey
    do update set wrong = excluded.wrong, locked_until = excluded.locked_until;
  refusal := case when guess.locked_until is null
    then app.failure('CODE_NOT_RECOGNISED', field, jsonb_build_object('triesLeft', 3 - guess.wrong))
    else app.failure('TOO_MANY_TRIES', field,
      jsonb_build_object('retryAt', app.instant(guess.locked_until))) end;
end $$;

-- Requests that hand out a code --------------------------------------------------------------

create function app.keep_request(device text, id text, partner uuid, code text) returns void
language sql set search_path = '' as $$
  insert into app.requests (request_hash, partner_id, sealed_code) values (
    app.peppered('request', device || ' ' || id), partner,
    extensions.pgp_sym_encrypt(code, device || ' ' || id, 'cipher-algo=aes256'))
$$;

-- The code this phone was already given for this request, or null.
create function app.earlier_code(device text, id text) returns text
language sql stable set search_path = '' as $$
  select extensions.pgp_sym_decrypt(r.sealed_code, device || ' ' || id)
  from app.requests r where r.request_hash = app.peppered('request', device || ' ' || id)
$$;

-- Answers ------------------------------------------------------------------------------------

create function app.preview_json(p app.partners) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'partnerCode', p.partner_code,
    'bankerName', (select m.name from app.members m where m.partner_id = p.id and m.is_banker),
    'status', p.status,
    'terms', app.terms_json(p),
    'openPeriods', coalesce((
      select jsonb_agg(n order by n) from generate_series(1, p.n_hands) as n
      where not exists (
        select from app.slot_shares s where s.partner_id = p.id and s.position = n
      )
    ), '[]'))
$$;

create function app.board_json(partner uuid, viewer text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'partnerCode', p.partner_code,
    'viewer', case when viewer is null then jsonb_build_object('role', 'banker')
      else jsonb_build_object('role', 'member', 'memberId', viewer) end,
    'partner', app.partner_json(p, viewer),
    'codes', coalesce((
      select jsonb_agg(jsonb_build_object('memberId', c.member_id,
        'issuedAt', app.instant(c.issued_at),
        'phones', (
          select count(*) from app.phones x
          where x.partner_id = c.partner_id and x.code_hash = c.code_hash
        )) order by c.issued_at, c.member_id)
      from app.member_codes c where c.partner_id = p.id and not c.retired and viewer is null
    ), '[]'))
  from app.partners p where p.id = partner
$$;

-- The API ------------------------------------------------------------------------------------

-- The terms, for anyone with the partner code. Nothing about the members.
create function public.preview_partner(p_partner_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  found_partner record;
begin
  select * into found_partner from app.find_partner(p_partner_code, app.clock());
  return coalesce(found_partner.refusal, app.preview_json(found_partner.p));
end $$;

-- Says whose code it is without opening anything.
create function public.identify(p_device text, p_partner_code text, p_member_code text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who record;
begin
  select * into who from app.sign_in(p_device, p_partner_code, p_member_code, null, app.clock());
  if who.refusal is not null then return who.refusal; end if;
  return (
    select jsonb_build_object('memberId', m.id, 'name', m.name, 'halves', m.halves,
      'positions', coalesce((
        select jsonb_agg(s.position order by s.position) from app.slot_shares s
        where s.partner_id = m.partner_id and s.member_id = m.id
      ), '[]'),
      'preview', app.preview_json(who.p))
    from app.members m where m.partner_id = (who.p).id and m.id = who.viewer
  );
end $$;

create function public.get_board(
  p_device text, p_partner_code text, p_member_code text default null, p_banker_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who record;
begin
  select * into who from app.sign_in(p_device, p_partner_code, p_member_code, p_banker_key,
    app.clock());
  if who.refusal is not null then return who.refusal; end if;
  insert into app.phones (partner_id, code_hash, device_hash)
    values ((who.p).id, who.code_hash, who.device_hash) on conflict do nothing;
  return app.board_json((who.p).id, who.viewer);
end $$;

create function public.create_partner(p_device text, p_id text, p_terms jsonb, p_banker jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  key text;
  earlier text;
  refusal jsonb;
  p app.partners;
  m app.members;
  problem text;
  problem_field text;
begin
  perform app.check_ids(p_device, p_id);
  perform pg_advisory_xact_lock(hashtextextended(p_device || ' ' || p_id, 3));
  key := app.earlier_code(p_device, p_id);
  if key is not null then
    select x.partner_code into earlier from app.partners x
      join app.requests r on r.partner_id = x.id
      where r.request_hash = app.peppered('request', p_device || ' ' || p_id);
    return jsonb_build_object('partnerCode', earlier, 'bankerKey', key);
  end if;
  refusal := app.too_busy('new partner', 20, '1 hour', 'connection', at);
  if refusal is not null then return refusal; end if;

  begin
    p := app.with_terms(p, p_terms);
    if app.is_blank(p_banker ->> 'name') then perform app.refuse('NAME_REQUIRED', 'bankerName'); end if;
    if char_length(p_banker ->> 'name') > 80 then
      perform app.refuse('TOO_LONG', 'bankerName');
    end if;
    p.id := gen_random_uuid();
    p.partner_code := app.new_partner_code(p.name);
    key := app.random_code(12);
    p.code_salt := extensions.gen_salt('bf', 10);
    p.banker_key_hash := extensions.crypt(key, p.code_salt);
    p.status := 'draft';
    p.created_at := at;
    insert into app.partners select p.*;
    m.partner_id := p.id;
    -- Members can see this id, so it must not lead back to the request that returns the key.
    m.id := 'banker-' || gen_random_uuid();
    m.halves := app.halves_of(p_banker);
    m.has_app := true;
    m.is_banker := true;
    m.status := 'active';
    m.added_by := 'banker';
    m := app.add_member(m, jsonb_build_object('name', p_banker ->> 'name'), at);
    perform app.seat(p, m, null);
  exception when sqlstate 'PRDNA' then
    get stacked diagnostics problem = message_text, problem_field = pg_exception_detail;
    return app.failure(problem, problem_field);
  end;

  perform app.record(p.id, jsonb_build_object('id', gen_random_uuid(), 'at', app.instant(at),
    'by', '{"role": "banker"}'::jsonb, 'type', 'create-partner'), false);
  perform app.keep_request(p_device, p_id, p.id, key);
  perform app.count_attempt('new partner', app.network(), at);
  return jsonb_build_object('partnerCode', p.partner_code, 'bankerKey', key);
end $$;

-- Asks the banker for a place. Returns the member's own code, which shows little until approved.
create function public.request_join(
  p_device text, p_id text, p_partner_code text, p_request jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  code text;
  found_partner record;
  p app.partners;
  -- Members can see this id, so it must not lead back to the request that returns the code.
  member text := 'member-' || gen_random_uuid();
  problem text;
  problem_field text;
begin
  perform app.check_ids(p_device, p_id);
  select * into found_partner from app.find_partner(p_partner_code, at);
  if found_partner.refusal is not null then return found_partner.refusal; end if;
  p := found_partner.p;
  perform pg_advisory_xact_lock(hashtextextended(p_device || ' ' || p_id, 3));
  code := app.earlier_code(p_device, p_id);
  if code is not null then return jsonb_build_object('memberCode', code); end if;
  found_partner.refusal := app.too_busy('join', 30, '1 hour', 'connection', at);
  if found_partner.refusal is not null then return found_partner.refusal; end if;
  -- Nobody can fill a banker's list with made-up people.
  if (select count(*) from app.members m where m.partner_id = p.id and m.status = 'requested') >= 50
  then
    return app.failure('TOO_MANY_TRIES', 'connection');
  end if;

  begin
    perform app.apply_event(p.id, '{"role": "guest"}', gen_random_uuid()::text,
      jsonb_strip_nulls(jsonb_build_object('type', 'request-join', 'memberId', member,
        'name', p_request ->> 'name', 'phone', p_request ->> 'phone',
        'halves', p_request -> 'halves', 'preferredPeriod', p_request -> 'preferredPeriod')), at);
  exception when sqlstate 'PRDNA' then
    get stacked diagnostics problem = message_text, problem_field = pg_exception_detail;
    return app.failure(problem, problem_field);
  end;
  code := app.issue_code(p, member, at);
  perform app.keep_request(p_device, p_id, p.id, code);
  perform app.count_attempt('join', app.network(), at);
  return jsonb_build_object('memberCode', code);
end $$;

create function public.send_event(
  p_device text, p_partner_code text, p_id text, p_event jsonb,
  p_member_code text default null, p_banker_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  type text := p_event ->> 'type';
  who record;
  is_new boolean;
  code text;
  problem text;
  problem_field text;
begin
  perform app.check_ids(p_id);
  if octet_length(p_event::text) > 8000 then
    raise exception 'the event is too long' using errcode = 'invalid_parameter_value';
  end if;
  select * into who from app.sign_in(p_device, p_partner_code, p_member_code, p_banker_key, at);
  if who.refusal is not null then return who.refusal; end if;
  -- Asking to join has its own function, which hands the code to the person asking.
  if type = 'request-join' then return app.failure('NOT_ALLOWED', 'by'); end if;

  begin
    is_new := app.apply_event((who.p).id, who.actor, p_id, p_event, at);
  exception when sqlstate 'PRDNA' then
    get stacked diagnostics problem = message_text, problem_field = pg_exception_detail;
    return app.failure(problem, problem_field);
  end;

  if is_new then
    -- Whoever has just left can't get back in: removed, replaced, or never approved.
    update app.member_codes c set retired = true
      where c.partner_id = (who.p).id and not c.retired and not exists (
        select from app.members m
        where m.partner_id = c.partner_id and m.id = c.member_id and m.status <> 'replaced'
      );
    if type in ('add-member', 'replace-member') then
      code := app.issue_code(who.p, p_event ->> 'memberId', at);
      perform app.keep_request(p_device, p_id, (who.p).id, code);
    end if;
  elsif who.viewer is null then
    code := app.earlier_code(p_device, p_id);
  end if;
  return jsonb_strip_nulls(jsonb_build_object('memberCode', code))
    || jsonb_build_object('board', app.board_json((who.p).id, who.viewer));
end $$;

create function public.reset_member_code(
  p_device text, p_partner_code text, p_id text, p_member_id text,
  p_member_code text default null, p_banker_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  who record;
  code text;
begin
  perform app.check_ids(p_id, p_member_id);
  select * into who from app.sign_in(p_device, p_partner_code, p_member_code, p_banker_key, at);
  if who.refusal is not null then return who.refusal; end if;
  if who.viewer is not null then return app.failure('NOT_ALLOWED', 'by'); end if;
  perform from app.partners x where x.id = (who.p).id for update;
  if not exists (
    select from app.member_codes c
    where c.partner_id = (who.p).id and c.member_id = p_member_id and not c.retired
  ) then
    return app.failure('MEMBER_NOT_FOUND', 'memberId');
  end if;

  code := app.earlier_code(p_device, p_id);
  if code is null then
    code := app.issue_code(who.p, p_member_id, at);
    perform app.keep_request(p_device, p_id, (who.p).id, code);
    perform app.record((who.p).id, jsonb_build_object('id', gen_random_uuid(),
      'at', app.instant(at), 'by', who.actor, 'type', 'reset-member-code',
      'memberId', p_member_id), false);
  end if;
  return jsonb_build_object('memberCode', code, 'board', app.board_json((who.p).id, null));
end $$;

-- Who may call what: only these seven functions, and only from the app's public key -----------

revoke all on all tables in schema app from public, anon, authenticated, service_role;
revoke all on all functions in schema app from public, anon, authenticated, service_role;
revoke all on function
  public.preview_partner, public.identify, public.get_board, public.create_partner,
  public.request_join, public.send_event, public.reset_member_code
  from public, anon, authenticated, service_role;
grant execute on function
  public.preview_partner, public.identify, public.get_board, public.create_partner,
  public.request_join, public.send_event, public.reset_member_code
  to anon;
