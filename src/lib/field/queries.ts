import type { FieldSession } from "@/lib/require-field-session";
import { assignedPropertyIds, canAccessProperty, loadTaskForSession } from "@/lib/field/access";
import { TASK_MEDIA_BUCKET, SIGNED_URL_SECONDS, OPEN_TASK_STATUSES, TASK_STATUSES, TASK_TYPES } from "@/lib/field/constants";
import { splitMyDayTasks } from "@/lib/field/dates";
import { loadKeyMap, loadPropertyMap, PROPERTY_SUMMARY_SELECT, withTaskFlags } from "@/lib/field/enrich";
import { skippedBlockerCount } from "@/lib/field/execution";
import { migrationHint } from "@/lib/field/http";
import { isInspectionTaskType, normalizeInspectionData } from "@/lib/field/inspection-schema";
import { loadOwnerMap } from "@/lib/field/owners";
import { displayReuseValue } from "@/lib/field/reuse";
import { loadActiveTenant, loadActiveTenantMap, propertyNeedsTenantHint } from "@/lib/field/tenants";
import { loadPublishedClientReport } from "@/lib/field/client-report";
import { canDeleteTasks } from "@/lib/field/delete-task";
import { createServiceSupabase } from "@/lib/supabase/server";
import { daysVacant } from "@/lib/field/dates";

const TASK_LIST_SELECT =
  "id, organization_id, customer_property_id, task_type, title, assignee_id, status, priority, due_at, scheduled_at, started_at, completed_at, internal_notes, owner_visible_summary";

const TASK_DETAIL_SELECT =
  "id, organization_id, customer_property_id, tenancy_id, stage_key, task_type, title, assignee_id, status, priority, due_at, scheduled_at, started_at, completed_at, internal_notes, owner_visible_summary, source, exception_type, exception_note";

const CHECKLIST_SELECT =
  "id, task_id, label, item_type, is_blocker, reuse_source, value, is_done, sort_order, outcome, note, exception_reason, created_at";

const ATTACHMENT_SELECT = "id, task_id, storage_path, kind, section_key, caption, created_at";

const PROPERTY_LIST_SELECT = PROPERTY_SUMMARY_SELECT;

export type TaskListFilters = {
  status?: string | null;
  type?: string | null;
  overdue?: boolean;
  mine?: boolean;
  view?: string | null;
  review?: boolean;
};

function localityMatch(property: { area?: string | null; city?: string | null }, localities: string[]) {
  const haystack = [property.area, property.city].filter(Boolean).map((value) => String(value).toLowerCase());
  return localities.some((locality) => {
    const needle = locality.trim().toLowerCase();
    return needle && haystack.some((value) => value.includes(needle) || needle.includes(value));
  });
}

async function signStoragePaths(
  supabase: FieldSession["supabase"],
  paths: string[],
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>();
  const unique = Array.from(new Set(paths.filter(Boolean)));
  if (unique.length === 0) return map;
  const { data } = await supabase.storage.from(TASK_MEDIA_BUCKET).createSignedUrls(unique, SIGNED_URL_SECONDS);
  for (const row of data ?? []) {
    if (row.path) map.set(row.path, row.signedUrl ?? null);
  }
  return map;
}

export async function loadFieldStaff(session: FieldSession) {
  const { data, error } = await session.supabase
    .from("org_members")
    .select("user_id, role, display_name, is_active")
    .eq("organization_id", session.orgId)
    .eq("is_active", true)
    .order("display_name");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function loadFieldTemplates(session: FieldSession) {
  const { data, error } = await session.supabase
    .from("workflow_templates")
    .select("id, name, stage_key, version, is_active")
    .eq("organization_id", session.orgId)
    .eq("is_active", true)
    .order("name");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function loadFieldMe(session: FieldSession) {
  const propertyIds = session.isOps ? [] : await assignedPropertyIds(session);
  let zoneQuery = session.supabase.from("customer_properties").select("zone_id").not("zone_id", "is", null);

  if (!session.isOps) {
    if (propertyIds.length === 0) {
      zoneQuery = zoneQuery.eq("primary_pm_id", session.user.id);
    } else {
      zoneQuery = zoneQuery.or(`id.in.(${propertyIds.join(",")}),primary_pm_id.eq.${session.user.id}`);
    }
  }

  const { data: propertyZones, error: zoneError } = await zoneQuery;
  if (zoneError) throw new Error(migrationHint(zoneError.message));

  const zoneIds = Array.from(new Set((propertyZones ?? []).map((row) => row.zone_id).filter(Boolean))) as string[];

  let zones: { id: string; name: string; localities: string[] }[] = [];
  if (zoneIds.length > 0) {
    const { data, error } = await session.supabase
      .from("zones")
      .select("id, name, localities")
      .eq("organization_id", session.orgId)
      .in("id", zoneIds)
      .order("name");
    if (error) throw new Error(error.message);
    zones = data ?? [];
  } else if (session.isOps) {
    const { data, error } = await session.supabase
      .from("zones")
      .select("id, name, localities")
      .eq("organization_id", session.orgId)
      .order("name");
    if (error) throw new Error(error.message);
    zones = data ?? [];
  }

  return {
    user: {
      id: session.user.id,
      email: session.email,
      displayName: session.displayName,
    },
    orgId: session.orgId,
    orgRole: session.orgRole,
    isOps: session.isOps,
    isFieldPm: session.isFieldPm,
    zones,
  };
}

export async function loadFieldZones(session: FieldSession) {
  const [{ data, error }, { data: properties }] = await Promise.all([
    session.supabase
      .from("zones")
      .select("id, name, description, localities, created_at, updated_at")
      .eq("organization_id", session.orgId)
      .order("name"),
    session.supabase.from("customer_properties").select("id, customer_id, area, city, zone_id"),
  ]);
  if (error) throw new Error(error.message);

  const owners = await loadOwnerMap(
    session.supabase,
    (properties ?? []).map((row) => row.customer_id).filter(Boolean),
    { slim: true },
  );
  const active = (properties ?? []).filter((row) => {
    const owner = row.customer_id ? owners.get(row.customer_id) : null;
    return !owner?.archived_at;
  });

  return (data ?? []).map((zone) => ({
    ...zone,
    matching_property_count: active.filter((property) => localityMatch(property, zone.localities ?? [])).length,
  }));
}

export async function loadFieldTasks(session: FieldSession, filters: TaskListFilters = {}) {
  let query = session.supabase
    .from("tasks")
    .select(TASK_LIST_SELECT)
    .eq("organization_id", session.orgId)
    .order("due_at", { ascending: true, nullsFirst: false });

  const status = filters.status ?? null;
  const type = filters.type ?? null;
  const overdue = filters.overdue === true;
  const mine = filters.mine === true;
  const view = filters.view ?? null;
  const review = filters.review === true;

  if (review) {
    query = query.eq("status", "completed");
  } else if (status && (TASK_STATUSES as readonly string[]).includes(status)) {
    query = query.eq("status", status);
  }
  if (type && (TASK_TYPES as readonly string[]).includes(type)) {
    query = query.eq("task_type", type);
  }
  if (mine) {
    query = query.eq("assignee_id", session.user.id);
  } else if (session.isFieldPm) {
    const propertyIds = await assignedPropertyIds(session);
    if (propertyIds.length === 0) {
      query = query.eq("assignee_id", session.user.id);
    } else {
      query = query.or(`assignee_id.eq.${session.user.id},customer_property_id.in.(${propertyIds.join(",")})`);
    }
  }

  const { data, error } = await query;
  if (error) throw new Error(migrationHint(error.message));

  let tasks = (data ?? []).map(withTaskFlags);
  if (overdue) tasks = tasks.filter((task) => task.overdue);

  if (view === "myday") {
    const split = splitMyDayTasks(tasks);
    tasks = [...split.today, ...split.overdue];
  }

  const propertyIds = tasks.map((task) => task.customer_property_id).filter((id): id is string => !!id);

  const [properties, keys, staffResult] = await Promise.all([
    loadPropertyMap(session.supabase, propertyIds),
    loadKeyMap(session.supabase, propertyIds),
    session.supabase.from("org_members").select("user_id, display_name").eq("organization_id", session.orgId),
  ]);

  const customerIds = Array.from(properties.values())
    .map((property) => property.customer_id)
    .filter((id): id is string => !!id);

  const [owners, tenantsResult, attachmentsResult] = await Promise.all([
    loadOwnerMap(session.supabase, customerIds, { slim: true }),
    loadActiveTenantMap(session.supabase, propertyIds).catch(() => new Map<string, { full_name: string }>()),
    review && tasks.length > 0
      ? session.supabase
          .from("task_attachments")
          .select("task_id, kind")
          .in(
            "task_id",
            tasks.map((task) => task.id),
          )
      : Promise.resolve({ data: [] as { task_id: string; kind: string }[] }),
  ]);

  const staffNames = new Map((staffResult.data ?? []).map((row) => [row.user_id, row.display_name]));
  const photoCounts = new Map<string, number>();
  for (const attachment of attachmentsResult.data ?? []) {
    if (attachment.kind !== "photo") continue;
    photoCounts.set(attachment.task_id, (photoCounts.get(attachment.task_id) ?? 0) + 1);
  }

  return tasks
    .map((task) => {
      const property = task.customer_property_id ? properties.get(task.customer_property_id) ?? null : null;
      const owner = property?.customer_id ? owners.get(property.customer_id) ?? null : null;
      return {
        ...task,
        property,
        owner,
        owner_name: owner?.name ?? null,
        tenant_name: task.customer_property_id ? tenantsResult.get(task.customer_property_id)?.full_name ?? null : null,
        keys: task.customer_property_id ? keys.get(task.customer_property_id) ?? null : null,
        assignee_name: task.assignee_id ? staffNames.get(task.assignee_id) ?? "Staff" : "Unassigned",
        photo_count: photoCounts.get(task.id) ?? 0,
      };
    })
    .filter((task) => !task.owner?.archived_at);
}

export async function loadFieldTaskDetail(session: FieldSession, taskId: string) {
  const task = await loadTaskForSession(session, taskId);
  if (!task) return null;

  const propertyId = task.customer_property_id as string | null;
  const admin = createServiceSupabase() ?? session.supabase;

  const [
    { data: checklist, error: checklistError },
    { data: attachments, error: attachmentError },
    { data: visit },
    { data: staff },
    { data: activity },
    properties,
    keys,
    tenant,
    propertyMaster,
    previousVisitRows,
    clientReport,
  ] = await Promise.all([
    session.supabase
      .from("task_checklist_items")
      .select(CHECKLIST_SELECT)
      .eq("task_id", task.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    session.supabase
      .from("task_attachments")
      .select(ATTACHMENT_SELECT)
      .eq("task_id", task.id)
      .order("created_at", { ascending: true }),
    session.supabase.from("visits").select("*").eq("task_id", task.id).maybeSingle(),
    session.supabase.from("org_members").select("user_id, display_name").eq("organization_id", session.orgId),
    admin
      .from("admin_activity_log")
      .select("id, created_at, actor_email, action, summary")
      .eq("resource_type", "task")
      .eq("resource_id", task.id)
      .order("created_at", { ascending: false })
      .limit(40),
    propertyId ? loadPropertyMap(session.supabase, [propertyId]) : Promise.resolve(new Map()),
    propertyId ? loadKeyMap(session.supabase, [propertyId]) : Promise.resolve(new Map()),
    propertyId ? loadActiveTenant(session.supabase, propertyId).catch(() => null) : Promise.resolve(null),
    propertyId
      ? session.supabase.from("customer_properties").select("appliances").eq("id", propertyId).maybeSingle()
      : Promise.resolve({ data: null }),
    propertyId
      ? session.supabase
          .from("visits")
          .select(
            "id, visit_kind, completed_at, owner_summary, internal_notes, task_id, inspection_data, overall_condition, property_action_status, follow_up_required, immediate_escalation",
          )
          .eq("customer_property_id", propertyId)
          .not("completed_at", "is", null)
          .neq("task_id", task.id)
          .order("completed_at", { ascending: false })
          .limit(3)
      : Promise.resolve({ data: [] }),
    task.status === "completed" ? loadPublishedClientReport(session, propertyId, task.id) : Promise.resolve(null),
  ]);

  if (checklistError) throw new Error(checklistError.message);
  if (attachmentError) throw new Error(attachmentError.message);

  const staffNames = new Map((staff ?? []).map((row) => [row.user_id, row.display_name]));
  const property = propertyId ? properties.get(propertyId) ?? null : null;
  const owners = property?.customer_id
    ? await loadOwnerMap(session.supabase, [property.customer_id])
    : new Map();
  const owner = property?.customer_id ? owners.get(property.customer_id) ?? null : null;
  if (owner?.archived_at) return null;

  const signed = await signStoragePaths(
    session.supabase,
    (attachments ?? []).map((attachment) => attachment.storage_path),
  );
  const media = (attachments ?? []).map((attachment) => ({
    ...attachment,
    signedUrl: signed.get(attachment.storage_path) ?? null,
  }));

  const inspectionData = isInspectionTaskType(task.task_type)
    ? normalizeInspectionData(visit?.inspection_data, propertyMaster.data?.appliances)
    : null;

  return {
    task: {
      ...withTaskFlags(task),
      assignee_name: task.assignee_id ? staffNames.get(task.assignee_id) ?? "Staff" : null,
    },
    checklist: (checklist ?? []).map((item) => ({
      ...item,
      value: displayReuseValue(item.value),
    })),
    skippedBlockers: skippedBlockerCount(checklist ?? []),
    activity: activity ?? [],
    staff: staff ?? [],
    attachments: media,
    visit: visit ?? null,
    property,
    owner,
    tenant,
    needsTenant: propertyNeedsTenantHint(property) && !tenant,
    inspection: inspectionData,
    previousVisits: previousVisitRows.data ?? [],
    keys: propertyId ? keys.get(propertyId) ?? null : null,
    clientReport,
    canDelete: canDeleteTasks(session.orgRole),
  };
}

export async function loadFieldProperties(
  session: FieldSession,
  filters: { q?: string | null; needsMode?: boolean } = {},
) {
  const q = (filters.q ?? "").trim().toLowerCase();
  const needsMode = filters.needsMode === true;

  let query = session.supabase.from("customer_properties").select(PROPERTY_LIST_SELECT).order("full_address", { ascending: true });

  if (session.isFieldPm) {
    const ids = await assignedPropertyIds(session);
    if (ids.length === 0) {
      query = query.eq("primary_pm_id", session.user.id);
    } else {
      query = query.or(`id.in.(${ids.join(",")}),primary_pm_id.eq.${session.user.id}`);
    }
  }

  const { data, error } = await query;
  if (error) throw new Error(migrationHint(error.message));

  const propertyIds = (data ?? []).map((row) => row.id);
  const customerIds = (data ?? []).map((row) => row.customer_id).filter(Boolean);

  const [owners, keys, tenants, openTasksResult, staffResult, zoneCountResult] = await Promise.all([
    loadOwnerMap(session.supabase, customerIds, { slim: true }),
    loadKeyMap(session.supabase, propertyIds),
    loadActiveTenantMap(session.supabase, propertyIds).catch(() => new Map()),
    propertyIds.length > 0
      ? session.supabase
          .from("tasks")
          .select("customer_property_id")
          .in("customer_property_id", propertyIds)
          .in("status", OPEN_TASK_STATUSES)
      : Promise.resolve({ data: [] as { customer_property_id: string | null }[] }),
    session.supabase.from("org_members").select("user_id, display_name").eq("organization_id", session.orgId),
    session.supabase.from("zones").select("id", { count: "exact", head: true }).eq("organization_id", session.orgId),
  ]);

  const openCounts = new Map<string, number>();
  for (const task of openTasksResult.data ?? []) {
    if (!task.customer_property_id) continue;
    openCounts.set(task.customer_property_id, (openCounts.get(task.customer_property_id) ?? 0) + 1);
  }
  const staffNames = new Map((staffResult.data ?? []).map((row) => [row.user_id, row.display_name]));

  let properties = (data ?? [])
    .map((row) => {
      const owner = row.customer_id ? owners.get(row.customer_id) ?? null : null;
      return {
        ...row,
        days_vacant: daysVacant(row.vacant_since),
        owner,
        owner_name: owner?.name ?? null,
        tenant_name: tenants.get(row.id)?.full_name ?? null,
        tenant: tenants.get(row.id) ?? null,
        keys: keys.get(row.id) ?? null,
        primary_pm_name: row.primary_pm_id ? staffNames.get(row.primary_pm_id) ?? null : null,
        open_task_count: openCounts.get(row.id) ?? 0,
        display_rent: row.target_rent ?? row.rental_value ?? null,
        needs_mode: row.property_status === "Vacant" && !row.ops_mode,
      };
    })
    .filter((row) => !row.owner?.archived_at);

  if (needsMode) properties = properties.filter((row) => row.needs_mode);
  if (q) {
    properties = properties.filter((row) =>
      [row.full_address, row.city, row.area, row.property_bhk, row.owner_name, row.tenant_name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }

  return {
    properties,
    zoneCount: zoneCountResult.count ?? 0,
    needsModeCount: properties.filter((row) => row.needs_mode).length,
  };
}

export async function loadFieldPropertyDetail(session: FieldSession, propertyId: string) {
  const allowed = await canAccessProperty(session, propertyId);
  if (!allowed) return null;

  const { data: property, error } = await session.supabase
    .from("customer_properties")
    .select(
      "id, customer_id, full_address, city, area, property_type, property_status, property_sqft, property_bhk, property_furnishing, rental_value, zone_id, primary_pm_id, ops_mode, vacant_since, target_rent, visit_cadence_months, next_visit_due, amenities, appliances, owner_preferences",
    )
    .eq("id", propertyId)
    .maybeSingle();
  if (error) throw new Error(migrationHint(error.message));
  if (!property) return null;

  const [
    owners,
    tenant,
    { data: keys },
    { data: events },
    { data: stages },
    { data: assignments },
    { data: schedule },
    { data: zone },
    { data: checklistTasks },
    { data: staff },
  ] = await Promise.all([
    property.customer_id ? loadOwnerMap(session.supabase, [property.customer_id]) : Promise.resolve(new Map()),
    loadActiveTenant(session.supabase, propertyId).catch(() => null),
    session.supabase.from("key_custody").select("*").eq("customer_property_id", propertyId).maybeSingle(),
    session.supabase
      .from("key_custody_events")
      .select("*")
      .eq("customer_property_id", propertyId)
      .order("moved_at", { ascending: false }),
    session.supabase
      .from("property_stages")
      .select("*")
      .eq("customer_property_id", propertyId)
      .order("created_at", { ascending: true }),
    session.supabase
      .from("property_assignments")
      .select("*")
      .eq("customer_property_id", propertyId)
      .order("starts_at", { ascending: false }),
    session.supabase
      .from("visit_schedules")
      .select("*")
      .eq("customer_property_id", propertyId)
      .eq("is_active", true)
      .maybeSingle(),
    property.zone_id
      ? session.supabase.from("zones").select("id, name, localities").eq("id", property.zone_id).maybeSingle()
      : Promise.resolve({ data: null }),
    session.supabase
      .from("tasks")
      .select("id, title, stage_key, status, task_type")
      .eq("customer_property_id", propertyId)
      .order("created_at", { ascending: false })
      .limit(20),
    session.supabase.from("org_members").select("user_id, display_name, role").eq("organization_id", session.orgId),
  ]);

  const owner = property.customer_id ? owners.get(property.customer_id) ?? null : null;
  if (owner?.archived_at) return null;

  const staffNames = new Map((staff ?? []).map((row) => [row.user_id, row.display_name || row.role]));
  const latestTaskIds = (stages ?? [])
    .map((stage) => (checklistTasks ?? []).find((task) => task.stage_key === stage.stage_key)?.id)
    .filter((id): id is string => !!id);

  const { data: checklistItems } =
    latestTaskIds.length > 0
      ? await session.supabase.from("task_checklist_items").select("task_id, is_done").in("task_id", latestTaskIds)
      : { data: [] as { task_id: string; is_done: boolean }[] };

  const itemsByTask = new Map<string, { is_done: boolean }[]>();
  for (const item of checklistItems ?? []) {
    const list = itemsByTask.get(item.task_id) ?? [];
    list.push(item);
    itemsByTask.set(item.task_id, list);
  }

  const stageProgress = (stages ?? []).map((stage) => {
    const related = (checklistTasks ?? []).filter((task) => task.stage_key === stage.stage_key);
    const latest = related[0];
    const items = latest ? itemsByTask.get(latest.id) ?? [] : [];
    return {
      ...stage,
      done: items.filter((item) => item.is_done).length,
      total: items.length,
      latestTaskId: latest?.id ?? null,
    };
  });

  return {
    property: {
      ...property,
      days_vacant: daysVacant(property.vacant_since),
      display_rent: property.target_rent ?? property.rental_value ?? null,
      needs_mode: property.property_status === "Vacant" && !property.ops_mode,
      primary_pm_name: property.primary_pm_id ? staffNames.get(property.primary_pm_id) ?? null : null,
    },
    owner,
    tenant,
    needsTenant: propertyNeedsTenantHint(property) && !tenant,
    keys: keys ?? null,
    keyEvents: events ?? [],
    stages: stageProgress,
    assignments: (assignments ?? []).map((assignment) => ({
      ...assignment,
      pm_name: staffNames.get(assignment.pm_user_id) ?? "Staff",
    })),
    schedule: schedule ?? null,
    zone: zone ?? null,
    recentTasks: checklistTasks ?? [],
  };
}

export { TASK_DETAIL_SELECT };
