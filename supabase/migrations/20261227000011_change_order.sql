-- Lets the banker change the draw order of a partner that has started. Slots that have drawn stay.

insert into app.event_rules values ('change-order', 'banker', '{active,paused}');

-- The slot now at order[n] becomes slot n. Returns what the log adds: whose draw moved, and where.
create function app.change_order(p app.partners, event jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  new_order int[];
  moved int[];
  moves jsonb;
  problem int;
begin
  if jsonb_typeof(event -> 'order') is distinct from 'array' then
    perform app.refuse('SLOT_NOT_FOUND', 'order');
  end if;
  select array_agg(case when app.whole(x.slot) between 1 and p.n_hands
      then app.whole(x.slot)::int end order by x.ord)
    into new_order from jsonb_array_elements(event -> 'order') with ordinality as x (slot, ord);
  -- Every slot exactly once.
  if (select count(distinct slot) from unnest(new_order) as slot) <> p.n_hands
    or cardinality(new_order) <> p.n_hands
  then
    perform app.refuse('SLOT_NOT_FOUND', 'order');
  end if;

  select array_agg(x.slot order by x.slot) into moved
    from unnest(new_order) with ordinality as x (slot, ord) where x.slot <> x.ord;
  if moved is null then perform app.refuse('NOTHING_CHANGED', 'order'); end if;
  select min(slot) into problem from unnest(moved) as slot where app.has_drawn(p.id, slot);
  if problem is not null then
    perform app.refuse('SLOT_ALREADY_DRAWN', 'slot-' || problem);
  end if;

  select jsonb_agg(jsonb_build_object('memberId', s.member_id, 'from', x.slot, 'to', x.ord)
      order by x.ord, s.ord)
    into moves
    from unnest(new_order) with ordinality as x (slot, ord)
    join app.slot_shares s on s.partner_id = p.id and s.position = x.slot
    where x.slot <> x.ord;
  -- A refusal below undoes this too.
  perform app.reorder(p.id, new_order);

  if p.fee_kind = 'first-draw' and 1 = any (moved) and exists (
    select from app.slot_shares s
    join app.members m on m.partner_id = s.partner_id and m.id = s.member_id
    where s.partner_id = p.id and s.position = 1 and not m.is_banker
  ) then
    perform app.refuse('BANKER_NOT_FIRST', 'slot-1');
  end if;
  -- Its drawer throws less that month, so another drawer would change what is owed.
  if p.last_drawer_exempt and p.n_hands = any (moved)
    and exists (select from app.live_throws(p.id) x where x.period = p.n_hands)
  then
    perform app.refuse('LAST_SLOT_FIXED', 'slot-' || p.n_hands);
  end if;
  -- Only slots that moved: an agreed swap may have put someone in a locked slot already.
  select min(s.position) into problem from app.slot_shares s
    join app.members m on m.partner_id = s.partner_id and m.id = s.member_id
    where s.partner_id = p.id and s.position <= p.locked_slots and s.position = any (moved)
      and not app.is_trusted(m);
  if problem is not null then perform app.refuse('SLOT_LOCKED', 'slot-' || problem); end if;

  -- They agreed to draw in another month, so they need to see the new one.
  update app.members x set terms_accepted_at = null
    where x.partner_id = p.id
      and x.id in (select m ->> 'memberId' from jsonb_array_elements(moves) as m);
  -- What was agreed was about the old order. Approved later, it would move people again.
  update app.swaps s set status = 'declined'
    where s.partner_id = p.id and s.status = 'open'
      and (s.slot_a = any (moved) or s.slot_b = any (moved));
  return jsonb_build_object('moves', moves);
end $$;

-- As before, with the new kind of event.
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
      'reverse-draw', 'request-swap', 'mark-default', 'replace-member', 'pause', 'change-order')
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
  when type = 'change-order' then
    changed := app.change_order(p, event);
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
