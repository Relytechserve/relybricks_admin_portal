-- Task deletion is org_admin only. Ops managers keep read/insert/update.

drop policy if exists "Ops manage tasks" on public.tasks;
drop policy if exists "Ops read tasks" on public.tasks;
drop policy if exists "Ops insert tasks" on public.tasks;
drop policy if exists "Ops update tasks" on public.tasks;
drop policy if exists "Org admin delete tasks" on public.tasks;

create policy "Ops read tasks"
  on public.tasks for select to authenticated
  using (public.is_org_ops(organization_id));

create policy "Ops insert tasks"
  on public.tasks for insert to authenticated
  with check (public.is_org_ops(organization_id));

create policy "Ops update tasks"
  on public.tasks for update to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

create policy "Org admin delete tasks"
  on public.tasks for delete to authenticated
  using (public.has_org_role(organization_id, array['org_admin'::text]));
