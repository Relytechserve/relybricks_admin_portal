do $$
declare
  cleaned text;
  next_outcome text;
begin
  select value, outcome into cleaned, next_outcome
  from public.task_checklist_items
  where id = '00000000-0000-0000-0000-000000000202';
  if cleaned is not null then
    raise exception 'empty JSON placeholder was not cleaned';
  end if;
  if next_outcome is distinct from 'pass' then
    raise exception 'done checklist item was not backfilled to pass';
  end if;
end $$;
