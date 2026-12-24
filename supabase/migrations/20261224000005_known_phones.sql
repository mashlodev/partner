-- People on one mobile network can share an address. Someone there searching for partner codes used
-- up the limit for everyone, so a banker's own phone was refused too. Phones that already opened a
-- partner now skip that limit for that partner. They can still only guess three codes in a row.

create function app.is_known_phone(p app.partners, device_hash bytea) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select from app.phones x
    where x.partner_id = p.id and x.device_hash = is_known_phone.device_hash and (
      x.code_hash = p.banker_key_hash or exists (
        select from app.member_codes c
        where c.partner_id = p.id and c.code_hash = x.code_hash and not c.retired
      ))
  )
$$;
revoke execute on function app.is_known_phone from public;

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
