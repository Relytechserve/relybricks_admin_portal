"use client";

import { useEffect, useState } from "react";
import { fieldFetch } from "@/lib/field/client";
import ZoneSuggestionChip from "@/components/zones/ZoneSuggestionChip";
import type { ExistingZone } from "@/lib/zones/recommender";

type ZoneOption = ExistingZone & { description?: string | null };

export default function PropertyZoneAssigner({
  propertyId,
  area,
  city,
  fullAddress,
}: {
  propertyId: string;
  area?: string | null;
  city?: string | null;
  fullAddress?: string | null;
}) {
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [zoneId, setZoneId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [zoneData, detail] = await Promise.all([
          fieldFetch<{ zones: ZoneOption[] }>("/api/field/zones"),
          fieldFetch<{ property: { zone_id: string | null } }>(`/api/field/properties/${propertyId}`),
        ]);
        if (cancelled) return;
        setZones(zoneData.zones ?? []);
        setZoneId(detail.property.zone_id ?? "");
        setReady(true);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Zone assignment unavailable.");
          setReady(true);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [propertyId]);

  async function saveZone(nextZoneId: string | null, starterZoneName?: string | null) {
    setSaving(true);
    setError(null);
    try {
      if (starterZoneName) {
        const applied = await fieldFetch<{ createdZones: Array<{ id: string; name: string }> }>(
          "/api/zones/recommendations/apply",
          {
            method: "POST",
            body: JSON.stringify({
              seedStarterZones: true,
              assignments: [{ propertyId, starterZoneName }],
            }),
          },
        );
        const zoneData = await fieldFetch<{ zones: ZoneOption[] }>("/api/field/zones");
        setZones(zoneData.zones ?? []);
        const created =
          (zoneData.zones ?? []).find((zone) => zone.name === starterZoneName) ?? applied.createdZones[0];
        setZoneId(created?.id ?? "");
      } else {
        await fieldFetch(`/api/field/properties/${propertyId}`, {
          method: "PATCH",
          body: JSON.stringify({ zone_id: nextZoneId }),
        });
        setZoneId(nextZoneId ?? "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save zone.");
    } finally {
      setSaving(false);
    }
  }

  if (!ready) {
    return <p className="text-xs text-stone-500">Loading zone assignment…</p>;
  }

  return (
    <div className="space-y-2 rounded-lg border border-stone-200 bg-white p-3">
      <label className="block text-xs font-medium text-stone-600">
        Field-ops zone
        <select
          value={zoneId}
          disabled={saving}
          onChange={(event) => void saveZone(event.target.value || null)}
          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800"
        >
          <option value="">No zone</option>
          {zones.map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.name}
            </option>
          ))}
        </select>
      </label>
      <ZoneSuggestionChip
        area={area}
        city={city}
        fullAddress={fullAddress}
        zones={zones}
        currentZoneId={zoneId || null}
        disabled={saving}
        onApply={(suggestion) => {
          if (suggestion.isNewStarterZone) {
            void saveZone(null, suggestion.zoneName);
            return;
          }
          void saveZone(suggestion.zoneId);
        }}
      />
      {error ? <p className="text-xs text-amber-700">{error}</p> : null}
    </div>
  );
}
