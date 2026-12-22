import {
  occupancyBadge,
  propertyAddressLine,
  propertyPrimaryLabel,
  type PropertyLabelSource,
} from "@/lib/field/property-label";

export default function PropertyIdentity({
  property,
  showOccupancy = true,
}: {
  property: PropertyLabelSource;
  showOccupancy?: boolean;
}) {
  const owner = property.owner_name?.trim() || "Owner";
  const tenant = property.tenant_name?.trim();
  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-center gap-2">
        <span className="break-words font-semibold text-slate-900">{owner}</span>
        {tenant ? (
          <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950">
            Tenant: {tenant}
          </span>
        ) : null}
      </p>
      <p className="mt-1 break-words text-sm text-slate-600">{propertyPrimaryLabel(property)}</p>
      <p className="mt-0.5 break-words text-xs text-slate-500">{propertyAddressLine(property)}</p>
      {showOccupancy ? (
        <p className="mt-1">
          <span
            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
              occupancyBadge(property).startsWith("Vacant")
                ? "bg-amber-100 text-amber-900"
                : "bg-emerald-100 text-emerald-900"
            }`}
          >
            {occupancyBadge(property)}
          </span>
        </p>
      ) : null}
    </div>
  );
}
