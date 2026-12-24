-- Clearing out old attempts could make two requests wait on each other, and the database then
-- cancels one of them. Rows that another request is already removing are now left to it.
create or replace function app.count_attempt(kind text, who bytea, at timestamptz) returns void
language sql set search_path = '' as $$
  delete from app.attempts a where a.ctid = any (array(
    select old.ctid from app.attempts old
    where old.at < count_attempt.at - interval '1 hour'
    for update skip locked
  ));
  insert into app.attempts (kind, who, at) select kind, who, at where who is not null;
$$;
