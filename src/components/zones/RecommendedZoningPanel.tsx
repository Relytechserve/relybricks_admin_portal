"use client";

import { useMemo, useState } from "react";
import { fieldFetch } from "@/lib/field/client";

type Confidence = "high" | "medium" | "needs_review";

type ExistingZone = {
  id: string;
  name: string;
  description?: string | null;
  localities?: string[] | null;
};

type StarterZone = {
  name: string;
  description: string;
  localities: string[];
};

type RecommendationRow = {
  propertyId: string;
  customerName: string | null;
  fullAddress: string | null;
  area: string | null;
  city: string | null;
  currentZoneId: string | null;
  currentZoneName: string | null;
  suggestedZoneId: string | null;
  suggestedZoneName: string | null;
  isNewStarterZone: boolean;
  confidence: Confidence;
  reason: string;
  extractedPin: string | null;
};

type RecommendationsPayload = {
  starterZonesMissing: StarterZone[];
  existingZones: ExistingZone[];
  summary: { total: number; high: number; medium: number; needsReview: number };
  recommendations: RecommendationRow[];
};

type ApplyResult = {
  createdZones: Array<{ id: string; name: string }>;
  updated: number;
  skipped: Array<{ propertyId: string; reason: string }>;
};

type RowState = RecommendationRow & {
  selected: boolean;
  choice: string;
};

const CONFIDENCE_STYLES: Record<Confidence, string> = {
  high: "bg-emerald-100 text-emerald-800",
  medium: "bg-amber-100 text-amber-900",
  needs_review: "bg-slate-200 text-slate-700",
};

const CONFIDENCE_LABELS: Record<Confidence, string> = {
  high: "High",
  medium: "Medium",
  needs_review: "Needs review",
};

function choiceFor(row: RecommendationRow): string {
  if (row.suggestedZoneId) return row.suggestedZoneId;
  if (row.isNewStarterZone && row.suggestedZoneName) return `starter:${row.suggestedZoneName}`;
  return "";
}

function parseChoice(choice: string): { zoneId?: string | null; starterZoneName?: string | null } {
  if (!choice) return { zoneId: null };
  if (choice.startsWith("starter:")) return { starterZoneName: choice.slice("starter:".length) };
  return { zoneId: choice };
}

export default function RecommendedZoningPanel({
  onApplied,
}: {
  onApplied?: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [includeAssigned, setIncludeAssigned] = useState(false);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [payload, setPayload] = useState<RecommendationsPayload | null>(null);
  const [rows, setRows] = useState<RowState[]>([]);

  const selectedCount = rows.filter((row) => row.selected && row.choice).length;

  const zoneOptions = useMemo(() => {
    const existing = payload?.existingZones ?? [];
    const missing = payload?.starterZonesMissing ?? [];
    const starters = missing.filter(
      (starter) => !existing.some((zone) => zone.name.trim().toLowerCase() === starter.name.trim().toLowerCase()),
    );
    return { existing, starters, missing };
  }, [payload]);

  const missing = zoneOptions.missing;

  async function loadRecommendations(nextIncludeAssigned = includeAssigned) {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await fieldFetch<RecommendationsPayload>(
        `/api/zones/recommendations${nextIncludeAssigned ? "?includeAssigned=1" : ""}`,
      );
      setPayload(data);
      setRows(
        (data.recommendations ?? []).map((row) => ({
          ...row,
          selected: row.confidence !== "needs_review" && !row.currentZoneId,
          choice: choiceFor(row),
        })),
      );
      setOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load zone recommendations.");
    } finally {
      setLoading(false);
    }
  }

  async function createStarterZones() {
    setSeeding(true);
    setError(null);
    try {
      const applied = await fieldFetch<ApplyResult>("/api/zones/recommendations/apply", {
        method: "POST",
        body: JSON.stringify({ seedStarterZones: true, assignments: [] }),
      });
      setResult(
        applied.createdZones.length
          ? `Created ${applied.createdZones.length} starter zone${applied.createdZones.length === 1 ? "" : "s"}.`
          : "Starter zones are already in place.",
      );
      await loadRecommendations();
      await onApplied?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create starter zones.");
    } finally {
      setSeeding(false);
    }
  }

  async function applySelected() {
    const assignments = rows
      .filter((row) => row.selected && row.choice)
      .map((row) => ({
        propertyId: row.propertyId,
        ...parseChoice(row.choice),
      }));
    if (assignments.length === 0) {
      setError("Select at least one property with a zone before applying.");
      return;
    }

    setApplying(true);
    setError(null);
    try {
      const applied = await fieldFetch<ApplyResult>("/api/zones/recommendations/apply", {
        method: "POST",
        body: JSON.stringify({
          seedStarterZones: missing.length > 0,
          assignments,
        }),
      });
      const skipped = applied.skipped.length ? ` ${applied.skipped.length} skipped.` : "";
      const created = applied.createdZones.length
        ? ` Created ${applied.createdZones.length} starter zone${applied.createdZones.length === 1 ? "" : "s"}.`
        : "";
      setResult(`Assigned ${applied.updated} propert${applied.updated === 1 ? "y" : "ies"}.${created}${skipped}`);
      await loadRecommendations();
      await onApplied?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply zone recommendations.");
    } finally {
      setApplying(false);
    }
  }

  return (
    <section className="mb-4 rounded-2xl border border-slate-200 bg-[#f8fafc] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-[#0f172a]">Recommended Zoning</h2>
          <p className="mt-1 text-sm text-slate-600">
            Group unzoned properties from area, address, and PIN using Relybricks starter corridors. No paid map APIs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadRecommendations()}
          disabled={loading}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#e18f0a] px-3 py-2 text-sm font-semibold text-[#0f172a] disabled:opacity-60"
        >
          {loading ? "Suggesting…" : "Suggest Zones"}
        </button>
      </div>

      {error ? <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {result ? (
        <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{result}</p>
      ) : null}

      {open && payload ? (
        <div className="mt-4 space-y-3">
          {missing.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-[#0f172a]">
              <p className="font-semibold">Starter zones to create on apply</p>
              <p className="mt-1 text-slate-700">
                {missing.map((zone) => zone.name).join(", ")} will be created automatically when you apply, or you can
                create them now.
              </p>
              <button
                type="button"
                onClick={() => void createStarterZones()}
                disabled={seeding}
                className="mt-2 inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
              >
                {seeding ? "Creating…" : "Create 6 Starter Zones"}
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="rounded-full bg-white px-2 py-1 font-semibold text-[#0f172a]">
              {payload.summary.total} properties
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-1 font-semibold text-emerald-800">
              High {payload.summary.high}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-1 font-semibold text-amber-900">
              Medium {payload.summary.medium}
            </span>
            <span className="rounded-full bg-slate-200 px-2 py-1 font-semibold text-slate-700">
              Needs review {payload.summary.needsReview}
            </span>
            <label className="ml-auto inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeAssigned}
                onChange={(event) => {
                  const next = event.target.checked;
                  setIncludeAssigned(next);
                  void loadRecommendations(next);
                }}
              />
              Include already assigned
            </label>
          </div>

          {rows.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600">
              No matching properties to review. Unzoned properties will appear here.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={rows.length > 0 && rows.every((row) => row.selected)}
                        onChange={(event) =>
                          setRows((current) => current.map((row) => ({ ...row, selected: event.target.checked })))
                        }
                        aria-label="Select all recommendations"
                      />
                    </th>
                    <th className="px-3 py-2">Property & Address</th>
                    <th className="px-3 py-2">Suggested Zone</th>
                    <th className="px-3 py-2">Confidence</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.propertyId} className="border-t border-slate-100 align-top">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(event) =>
                            setRows((current) =>
                              current.map((item) =>
                                item.propertyId === row.propertyId ? { ...item, selected: event.target.checked } : item,
                              ),
                            )
                          }
                          aria-label={`Select ${row.customerName ?? "property"}`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#0f172a]">{row.customerName ?? "Owner"}</p>
                        <p className="mt-0.5 break-words text-xs text-slate-600">
                          {row.fullAddress || "Address not recorded"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {[row.area, row.city].filter(Boolean).join(", ") || "Area / city not recorded"}
                          {row.currentZoneName ? ` · currently ${row.currentZoneName}` : " · unzoned"}
                        </p>
                        {row.extractedPin ? (
                          <span className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            PIN {row.extractedPin}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={row.choice}
                          onChange={(event) =>
                            setRows((current) =>
                              current.map((item) =>
                                item.propertyId === row.propertyId ? { ...item, choice: event.target.value } : item,
                              ),
                            )
                          }
                          className="w-full min-w-[12rem] rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm"
                        >
                          <option value="">No zone</option>
                          {zoneOptions.existing.map((zone) => (
                            <option key={zone.id} value={zone.id}>
                              {zone.name}
                            </option>
                          ))}
                          {zoneOptions.starters.map((zone) => (
                            <option key={zone.name} value={`starter:${zone.name}`}>
                              {zone.name} (create)
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${CONFIDENCE_STYLES[row.confidence]}`}
                        >
                          {CONFIDENCE_LABELS[row.confidence]}
                        </span>
                        <p className="mt-1 max-w-xs text-xs text-slate-600">{row.reason}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <button
            type="button"
            onClick={() => void applySelected()}
            disabled={applying || selectedCount === 0}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0f172a] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {applying ? "Applying…" : `Apply Selected (${selectedCount})`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
