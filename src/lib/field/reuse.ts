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
  rental_value?: number | string | null;
};

type KeyCustody = {
  holder_type?: string | null;
  holder_name?: string | null;
  copies_count?: number | null;
} | null;

export function isEmptyReuseValue(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" || trimmed === "{}" || trimmed === "[]" || trimmed.toLowerCase() === "null";
  }
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value as Record<string, unknown>).length === 0;
  return false;
}

export function formatAmenities(value: unknown): string {
  if (isEmptyReuseValue(value)) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).filter(Boolean).join(", ");
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, enabled]) => enabled !== false && enabled != null && enabled !== "")
      .map(([key, enabled]) => (enabled === true ? key : `${key}: ${String(enabled)}`))
      .join(", ");
  }
  return String(value);
}

export function formatAppliances(value: unknown): string {
  if (isEmptyReuseValue(value)) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (item && typeof item === "object") {
          const row = item as { name?: string; qty?: number; notes?: string };
          return [row.name, row.qty != null ? `x${row.qty}` : null, row.notes].filter(Boolean).join(" ");
        }
        return String(item);
      })
      .filter(Boolean)
      .join(", ");
  }
  return formatAmenities(value);
}

export function displayRent(targetRent: unknown, rentalValue: unknown): string | null {
  const value = targetRent ?? rentalValue;
  if (value == null || value === "") return null;
  return String(value);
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
      return formatAmenities(property.amenities) || null;
    case "property.appliances":
      return formatAppliances(property.appliances) || null;
    case "property.owner_preferences":
      return property.owner_preferences ?? null;
    case "property.target_rent":
      return displayRent(property.target_rent, property.rental_value);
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

export function displayReuseValue(value: string | null | undefined): string | null {
  if (isEmptyReuseValue(value)) return null;
  return value ?? null;
}
