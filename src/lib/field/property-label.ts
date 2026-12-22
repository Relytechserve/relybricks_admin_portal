export type PropertyLabelSource = {
  full_address?: string | null;
  area?: string | null;
  city?: string | null;
  owner_name?: string | null;
  tenant_name?: string | null;
  property_status?: string | null;
  property_bhk?: string | null;
  ops_mode?: string | null;
  needs_mode?: boolean | null;
};

const PRIMARY_MAX = 40;

export function truncateLabel(value: string, max = PRIMARY_MAX): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

export function propertyPrimaryLabel(property: PropertyLabelSource, max = PRIMARY_MAX): string {
  const firstLine = (property.full_address ?? "").split(/\r?\n/)[0]?.trim() ?? "";
  const unit = firstLine.split(",")[0]?.trim() ?? "";
  const area = property.area?.trim() ?? "";
  const city = property.city?.trim() ?? "";

  let label = unit;
  if (!label) label = area || city || "Untitled property";
  else if (area && !label.toLowerCase().includes(area.toLowerCase())) {
    const combined = `${label} · ${area}`;
    if (combined.length <= max) label = combined;
  }

  return truncateLabel(label, max);
}

export function occupancyBadge(property: PropertyLabelSource): string {
  const status = (property.property_status ?? "").trim();
  const vacant = status.toLowerCase() === "vacant";
  if (property.needs_mode || (vacant && !property.ops_mode)) return "Vacant — pick mode";
  if (vacant) return "Vacant";
  if (status.toLowerCase() === "occupied" || property.ops_mode === "rented") return "Rented";
  return status || "Occupancy unset";
}

export function propertyPlaceLabel(property: PropertyLabelSource): string {
  return [property.area, property.city].map((value) => value?.trim()).filter(Boolean).join(", ");
}

export function propertySecondaryLine(property: PropertyLabelSource): string {
  return [property.owner_name?.trim() || "Owner", propertyPlaceLabel(property) || null]
    .filter(Boolean)
    .join(" · ");
}

export function propertyHeadline(property: PropertyLabelSource): string {
  const owner = property.owner_name?.trim() || "Owner";
  const tenant = property.tenant_name?.trim();
  return tenant ? `${owner} · Tenant: ${tenant}` : owner;
}

export function propertyAddressLine(property: PropertyLabelSource): string {
  const place = propertyPlaceLabel(property);
  const address = property.full_address?.trim() ?? "";
  if (address && place && !address.toLowerCase().includes(place.toLowerCase())) {
    return `${address} · ${place}`;
  }
  return address || place || "Address not recorded";
}

export function propertyMatchesQuery(property: PropertyLabelSource, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [
    property.owner_name,
    property.tenant_name,
    property.area,
    property.city,
    property.full_address,
    property.property_bhk,
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(q));
}
