-- Lets people have their details deleted (FR-62). The name becomes "Former member 5", and what they
-- threw and drew stays, because the other members' records depend on it.

insert into app.event_rules values
  ('delete-phone', 'either', '{draft,active,paused,completed,cancelled}'),
  ('delete-name', 'either', '{draft,active,paused,completed,cancelled}');

create function app.detail_event(p app.partners, event jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  m app.members;
  former text;
begin
  select * into m from app.members x where x.partner_id = p.id and x.id = event ->> 'memberId';
  if not found then perform app.refuse('MEMBER_NOT_FOUND', 'memberId'); end if;
  if event ->> 'type' = 'delete-phone' then
    if m.phone is null then perform app.refuse('NOTHING_TO_DELETE', 'memberId'); end if;
    update app.members x set phone = null where x.partner_id = p.id and x.id = m.id;
    return;
  end if;
  -- The others need the name while money can still move.
  if p.status not in ('completed', 'cancelled') and m.status <> 'replaced' then
    perform app.refuse('WRONG_STATUS', 'status');
  end if;
  select 'Former member ' || count(*) into former
    from app.members x where x.partner_id = p.id and x.seq <= m.seq;
  if m.name = former and m.phone is null then
    perform app.refuse('NOTHING_TO_DELETE', 'memberId');
  end if;
  update app.members x set name = former, phone = null where x.partner_id = p.id and x.id = m.id;
end $$;
revoke execute on function app.detail_event from public, anon, authenticated, service_role;

-- As before, with the two new kinds of event.
create or replace function app.apply_event(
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
  when type in ('delete-phone', 'delete-name') then
    perform app.detail_event(p, event);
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
