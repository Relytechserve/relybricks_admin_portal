import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/lib/field/http";
import { missingStarterZones, starterZoneByName } from "@/lib/zones/recommender";

export type ZoneAssignmentInput = {
  propertyId: string;
  zoneId?: string | null;
  starterZoneName?: string | null;
};

export type ApplyRecommendationsResult = {
  createdZones: Array<{ id: string; name: string }>;
  updated: number;
  skipped: Array<{ propertyId: string; reason: string }>;
};

function namesEqual(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export async function loadOrgZones(supabase: SupabaseClient, orgId: string) {
  const { data, error } = await supabase
    .from("zones")
    .select("id, name, description, localities")
    .eq("organization_id", orgId)
    .order("name");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function seedMissingStarterZones(
  supabase: SupabaseClient,
  orgId: string,
  requestedNames?: string[],
): Promise<Array<{ id: string; name: string }>> {
  const existing = await loadOrgZones(supabase, orgId);
  const missing = missingStarterZones(existing);
  const wanted = requestedNames?.length
    ? missing.filter((starter) => requestedNames.some((name) => namesEqual(name, starter.name)))
    : missing;

  const created: Array<{ id: string; name: string }> = [];
  for (const starter of wanted) {
    const already = existing.find((zone) => namesEqual(zone.name, starter.name));
    if (already) continue;

    const { data, error } = await supabase
      .from("zones")
      .insert({
        organization_id: orgId,
        name: starter.name,
        description: starter.description,
        localities: starter.localities,
      })
      .select("id, name")
      .single();

    if (error) {
      const refreshed = await loadOrgZones(supabase, orgId);
      const raced = refreshed.find((zone) => namesEqual(zone.name, starter.name));
      if (raced) {
        existing.push(raced);
        continue;
      }
      throw new Error(error.message);
    }
    if (data) {
      created.push(data);
      existing.push({ ...data, description: starter.description, localities: starter.localities });
    }
  }
  return created;
}

export async function applyZoneAssignments(options: {
  supabase: SupabaseClient;
  orgId: string;
  seedStarterZones: boolean;
  assignments: ZoneAssignmentInput[];
}): Promise<ApplyRecommendationsResult> {
  const { supabase, orgId, assignments } = options;
  const starterNames = assignments
    .map((item) => item.starterZoneName?.trim())
    .filter((name): name is string => !!name);

  const shouldSeed = options.seedStarterZones || starterNames.length > 0;
  const createdZones = shouldSeed
    ? await seedMissingStarterZones(
        supabase,
        orgId,
        options.seedStarterZones ? undefined : starterNames,
      )
    : [];

  const zones = await loadOrgZones(supabase, orgId);
  const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
  const zoneByName = new Map(zones.map((zone) => [zone.name.trim().toLowerCase(), zone]));

  const skipped: Array<{ propertyId: string; reason: string }> = [];
  const updates = new Map<string | null, string[]>();

  for (const assignment of assignments) {
    if (!isUuid(assignment.propertyId)) {
      skipped.push({ propertyId: assignment.propertyId, reason: "Invalid property id." });
      continue;
    }

    let zoneId: string | null = assignment.zoneId ?? null;
    if (assignment.starterZoneName) {
      const starter = starterZoneByName(assignment.starterZoneName);
      const resolved =
        zoneByName.get(assignment.starterZoneName.trim().toLowerCase()) ??
        (starter ? zoneByName.get(starter.name.toLowerCase()) : undefined);
      if (!resolved) {
        skipped.push({
          propertyId: assignment.propertyId,
          reason: `Starter zone "${assignment.starterZoneName}" is not available.`,
        });
        continue;
      }
      zoneId = resolved.id;
    } else if (zoneId) {
      if (!isUuid(zoneId) || !zoneById.has(zoneId)) {
        skipped.push({ propertyId: assignment.propertyId, reason: "Zone not found in this organisation." });
        continue;
      }
    }

    const { data: property, error } = await supabase
      .from("customer_properties")
      .select("id")
      .eq("id", assignment.propertyId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!property) {
      skipped.push({ propertyId: assignment.propertyId, reason: "Property not found." });
      continue;
    }

    const bucket = updates.get(zoneId) ?? [];
    bucket.push(assignment.propertyId);
    updates.set(zoneId, bucket);
  }

  let updated = 0;
  for (const [zoneId, propertyIds] of Array.from(updates.entries())) {
    const uniqueIds = Array.from(new Set(propertyIds));
    const { error, count } = await supabase
      .from("customer_properties")
      .update({ zone_id: zoneId }, { count: "exact" })
      .in("id", uniqueIds);
    if (error) throw new Error(error.message);
    updated += count ?? uniqueIds.length;
  }

  return { createdZones, updated, skipped };
}
