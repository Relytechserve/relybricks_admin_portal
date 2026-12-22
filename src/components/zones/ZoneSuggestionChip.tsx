"use client";

import { useMemo } from "react";
import { recommendZone, type ExistingZone } from "@/lib/zones/recommender";

type ZoneSuggestionChipProps = {
  area?: string | null;
  fullAddress?: string | null;
  city?: string | null;
  zones: ExistingZone[];
  currentZoneId?: string | null;
  onApply: (suggestion: {
    zoneId: string | null;
    zoneName: string;
    isNewStarterZone: boolean;
  }) => void;
  disabled?: boolean;
};

export default function ZoneSuggestionChip({
  area,
  fullAddress,
  city,
  zones,
  currentZoneId,
  onApply,
  disabled,
}: ZoneSuggestionChipProps) {
  const suggestion = useMemo(
    () => recommendZone({ area, full_address: fullAddress, city }, zones),
    [area, fullAddress, city, zones],
  );

  if (!suggestion.suggestedZoneName || suggestion.confidence === "needs_review") return null;
  if (suggestion.suggestedZoneId && suggestion.suggestedZoneId === currentZoneId) return null;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() =>
        onApply({
          zoneId: suggestion.suggestedZoneId,
          zoneName: suggestion.suggestedZoneName as string,
          isNewStarterZone: suggestion.isNewStarterZone,
        })
      }
      className="inline-flex max-w-full items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-left text-xs font-semibold text-[#0f172a] hover:bg-amber-100 disabled:opacity-60"
      title={suggestion.reason}
    >
      Suggested: {suggestion.suggestedZoneName}
      {suggestion.isNewStarterZone ? " · create on apply" : ""}
    </button>
  );
}
