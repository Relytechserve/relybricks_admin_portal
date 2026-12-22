type PropertyMaster = {
  full_address?: string | null;
  city?: string | null;
  area?: string | null;
  property_bhk?: string | null;
  property_sqft?: number | null;
  property_furnishing?: string | null;
  amenities?: unknown;
  appliances?: unknown;
  owner_preferences?: string | null;
  target_rent?: number | string | null;
};

type KeyCustody = {
  holder_type?: string | null;
  holder_name?: string | null;
  copies_count?: number | null;
} | null;

function formatJson(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 0);
  } catch {
    return "";
  }
}

export function reuseValueForSource(
  reuseSource: string | null | undefined,
  property: PropertyMaster | null,
  keys: KeyCustody,
): string | null {
  if (!reuseSource || !property) return null;

  switch (reuseSource) {
    case "property.identity": {
      const parts = [
        property.full_address,
        property.area,
        property.city,
        property.property_bhk ? `${property.property_bhk} BHK` : null,
        property.property_sqft != null ? `${property.property_sqft} sqft` : null,
        property.property_furnishing,
      ].filter(Boolean);
      return parts.length ? parts.join(" · ") : null;
    }
    case "property.amenities":
      return formatJson(property.amenities) || null;
    case "property.appliances":
      return formatJson(property.appliances) || null;
    case "property.owner_preferences":
      return property.owner_preferences ?? null;
    case "property.target_rent":
      return property.target_rent == null || property.target_rent === ""
        ? null
        : String(property.target_rent);
    case "property.keys": {
      if (!keys) return null;
      const holder = [keys.holder_type, keys.holder_name].filter(Boolean).join(" · ");
      const copies = keys.copies_count != null ? `${keys.copies_count} copies` : null;
      return [holder, copies].filter(Boolean).join(" · ") || null;
    }
    default:
      return null;
  }
}
