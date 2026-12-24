-- Two ways back in for a banker who has lost the phone and the key: a spare key made beforehand, or
-- the approval of at least half of the members who use the app. Either one gives a new key, and
-- every earlier key stops working.

create table app.spare_keys (
  partner_id uuid primary key references app.partners,
  key_hash text not null
);

-- Replaced keys are kept, so a signed-out phone gets a clear answer.
create table app.old_keys (
  partner_id uuid not null references app.partners,
  key_hash text not null,
  primary key (partner_id, key_hash)
);

create table app.key_requests (
  partner_id uuid not null references app.partners,
  -- The phone and id it was asked with. Only that phone can collect the key.
  asked_by bytea not null,
  seq bigint generated always as identity,
  number text not null check (number ~ '^[0-9]{4}$'),
  asked_at timestamptz not null,
  approved_by text[] not null default '{}',
  primary key (partner_id, asked_by)
);

alter table app.spare_keys enable row level security;
alter table app.old_keys enable row level security;
alter table app.key_requests enable row level security;

-- Requests end by themselves after three days.
create function app.open_key_requests(partner uuid, at timestamptz)
returns setof app.key_requests
language sql stable set search_path = '' as $$
  select r.* from app.key_requests r
  where r.partner_id = partner and r.asked_at > at - interval '3 days'
$$;

-- Members who have opened the partner with the code they have now.
create function app.may_approve(partner uuid) returns setof text
language sql stable set search_path = '' as $$
  select m.id from app.members m
  where m.partner_id = partner and not m.is_banker and m.status in ('active', 'defaulted')
    and exists (
      select from app.member_codes c
      join app.phones x on x.partner_id = c.partner_id and x.code_hash = c.code_hash
      where c.partner_id = m.partner_id and c.member_id = m.id and not c.retired
    )
$$;

-- At least half of them, and never one person alone.
create function app.approvals_needed(partner uuid) returns int
language sql stable set search_path = '' as $$
  select greatest(2, (count(*) + 1) / 2)::int from app.may_approve(partner)
$$;

create function app.approvals(r app.key_requests) returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(x.id order by x.ord), '{}')
  from unnest(r.approved_by) with ordinality as x (id, ord)
  where x.id in (select app.may_approve(r.partner_id))
$$;

create function app.key_progress(r app.key_requests) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('number', r.number, 'approvals', cardinality(app.approvals(r)),
    'needed', app.approvals_needed(r.partner_id))
$$;

create function app.note_key(partner uuid, type text, by jsonb, at timestamptz) returns void
language sql set search_path = '' as $$
  select app.record(partner, jsonb_strip_nulls(jsonb_build_object('id', gen_random_uuid(),
    'at', app.instant(at), 'by', by, 'type', type, 'memberId', by ->> 'memberId')), true)
$$;

-- Every earlier way in as the banker stops working. Needs the partner's row locked.
create function app.replace_banker_key(p app.partners, device text, id text, at timestamptz)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  key text := app.random_code(12);
begin
  insert into app.old_keys select p.id, x.banker_key_hash from app.partners x where x.id = p.id
    on conflict do nothing;
  insert into app.old_keys select s.partner_id, s.key_hash from app.spare_keys s
    where s.partner_id = p.id on conflict do nothing;
  delete from app.spare_keys s where s.partner_id = p.id;
  delete from app.key_requests r where r.partner_id = p.id;
  update app.partners x set banker_key_hash = extensions.crypt(key, x.code_salt) where x.id = p.id;
  perform app.keep_request(device, id, p.id, key);
  perform app.note_key(p.id, 'new-banker-key', '{"role": "banker"}', at);
  return jsonb_build_object('bankerKey', key);
end $$;

-- As before, but a replaced key and a spare key each get their own answer.
create or replace function app.sign_in(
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
  is_known boolean;
begin
  perform app.check_ids(device);
  device_hash := app.peppered('device', device);
  select * into p from app.partners x
    where x.partner_code = sign_in.partner_code and app.is_known_phone(x, sign_in.device_hash);
  is_known := found;
  if not is_known then
    select * into found_partner from app.find_partner(partner_code, at);
    p := found_partner.p;
    refusal := found_partner.refusal;
    if refusal is not null then return; end if;
  end if;
  this_partner := convert_to(p.id::text, 'UTF8');

  if not is_known then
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
    if exists (
      select from app.old_keys o where o.partner_id = p.id and o.key_hash = sign_in.code_hash
    ) then
      refusal := app.failure('CODE_RESET', field);
      return;
    end if;
    -- Right, so it isn't a wrong guess, but it opens nothing by itself.
    if exists (
      select from app.spare_keys s where s.partner_id = p.id and s.key_hash = sign_in.code_hash
    ) then
      delete from app.guesses g where g.partner_id = p.id and g.device_hash = sign_in.device_hash;
      refusal := app.failure('SPARE_KEY', field);
      return;
    end if;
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

-- As before, with the requests for a new banker key.
create or replace function app.board_json(partner uuid, viewer text) returns jsonb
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
    ), '[]'),
    'keyRequests', coalesce((
      select jsonb_agg(jsonb_build_object('number', r.number, 'askedAt', app.instant(r.asked_at),
        'approvedBy', to_jsonb(app.approvals(r)), 'needed', app.approvals_needed(p.id))
        order by r.seq)
      from app.open_key_requests(p.id, app.clock()) r
      -- Someone still waiting to be approved has no say in it.
      where viewer is null or not exists (
        select from app.members m
        where m.partner_id = p.id and m.id = viewer and m.status = 'requested'
      )
    ), '[]'),
    'hasSpareKey', viewer is null and exists (
      select from app.spare_keys s where s.partner_id = p.id
    ))
  from app.partners p where p.id = partner
$$;

-- The API ------------------------------------------------------------------------------------

create function public.make_spare_key(
  p_device text, p_partner_code text, p_id text,
  p_member_code text default null, p_banker_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who record;
  key text;
begin
  perform app.check_ids(p_id);
  select * into who
    from app.sign_in(p_device, p_partner_code, p_member_code, p_banker_key, app.clock());
  if who.refusal is not null then return who.refusal; end if;
  if who.viewer is not null then return app.failure('NOT_ALLOWED', 'by'); end if;
  perform from app.partners x where x.id = (who.p).id for update;
  key := app.earlier_code(p_device, p_id);
  if key is null then
    key := app.random_code(12);
    insert into app.old_keys select s.partner_id, s.key_hash from app.spare_keys s
      where s.partner_id = (who.p).id on conflict do nothing;
    insert into app.spare_keys values ((who.p).id, extensions.crypt(key, (who.p).code_salt))
      on conflict (partner_id) do update set key_hash = excluded.key_hash;
    perform app.keep_request(p_device, p_id, (who.p).id, key);
  end if;
  return jsonb_build_object('spareKey', key, 'board', app.board_json((who.p).id, null));
end $$;

create function public.use_spare_key(
  p_device text, p_partner_code text, p_id text, p_spare_key text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  key text;
  who record;
begin
  perform app.check_ids(p_device, p_id);
  perform pg_advisory_xact_lock(hashtextextended(p_device || ' ' || p_id, 3));
  key := app.earlier_code(p_device, p_id);
  if key is not null then return jsonb_build_object('bankerKey', key); end if;
  select * into who from app.sign_in(p_device, p_partner_code, null, coalesce(p_spare_key, ''), at);
  if who.refusal is null then return app.failure('CODE_NOT_RECOGNISED', 'bankerKey'); end if;
  if who.refusal -> 'error' ->> 'code' <> 'SPARE_KEY' then return who.refusal; end if;
  perform from app.partners x where x.id = (who.p).id for update;
  -- It works once, even if two phones send it together.
  if not exists (
    select from app.spare_keys s where s.partner_id = (who.p).id and s.key_hash = who.code_hash
  ) then
    return app.failure('CODE_RESET', 'bankerKey');
  end if;
  return app.replace_banker_key(who.p, p_device, p_id, at);
end $$;

create function public.ask_for_key(p_device text, p_partner_code text, p_id text) returns jsonb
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
  if (select count(*) from app.open_key_requests(p.id, at)) >= 3 then
    return app.failure('TOO_MANY_KEY_REQUESTS', 'partnerCode');
  end if;
  refusal := app.too_busy('key request', 20, '1 hour', 'partnerCode', at);
  if refusal is not null then return refusal; end if;
  delete from app.key_requests x
    where x.partner_id = p.id and x.asked_at <= at - interval '3 days';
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

create function public.collect_key(p_device text, p_partner_code text, p_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  asker bytea := app.peppered('key request', p_device || ' ' || p_id);
  found_partner record;
  p app.partners;
  r app.key_requests;
  key text;
begin
  perform app.check_ids(p_device, p_id);
  select * into found_partner from app.find_partner(p_partner_code, at);
  if found_partner.refusal is not null then return found_partner.refusal; end if;
  p := found_partner.p;
  perform from app.partners x where x.id = p.id for update;
  key := app.earlier_code(p_device, p_id);
  if key is not null then return jsonb_build_object('bankerKey', key); end if;
  select * into r from app.open_key_requests(p.id, at) x where x.asked_by = asker;
  if not found then return app.failure('KEY_REQUEST_NOT_FOUND', 'partnerCode'); end if;
  if cardinality(app.approvals(r)) < app.approvals_needed(p.id) then
    return app.key_progress(r);
  end if;
  return app.replace_banker_key(p, p_device, p_id, at);
end $$;

-- A member approves. The banker can only stop a request, because a banker who still has the key
-- doesn't need a new one.
create function public.answer_key_request(
  p_device text, p_partner_code text, p_number text,
  p_member_code text default null, p_banker_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := app.clock();
  who record;
  r app.key_requests;
begin
  select * into who from app.sign_in(p_device, p_partner_code, p_member_code, p_banker_key, at);
  if who.refusal is not null then return who.refusal; end if;
  perform from app.partners x where x.id = (who.p).id for update;
  if who.viewer is not null and who.viewer not in (select app.may_approve((who.p).id)) then
    return app.failure('NOT_ALLOWED', 'by');
  end if;
  select * into r from app.open_key_requests((who.p).id, at) x where x.number = p_number;
  if not found then return app.failure('KEY_REQUEST_NOT_FOUND', 'number'); end if;
  if who.viewer is null then
    delete from app.key_requests x where x.partner_id = r.partner_id and x.asked_by = r.asked_by;
    perform app.note_key(r.partner_id, 'stop-banker-key', who.actor, at);
  elsif who.viewer <> all (r.approved_by) then
    update app.key_requests x set approved_by = x.approved_by || who.viewer
      where x.partner_id = r.partner_id and x.asked_by = r.asked_by;
    perform app.note_key(r.partner_id, 'approve-banker-key', who.actor, at);
  end if;
  return jsonb_build_object('board', app.board_json((who.p).id, who.viewer));
end $$;

revoke all on all tables in schema app from public, anon, authenticated, service_role;
revoke all on all functions in schema app from public, anon, authenticated, service_role;
revoke all on function public.make_spare_key, public.use_spare_key, public.ask_for_key,
  public.collect_key, public.answer_key_request
  from public, anon, authenticated, service_role;
grant execute on function public.make_spare_key, public.use_spare_key, public.ask_for_key,
  public.collect_key, public.answer_key_request
  to anon;
