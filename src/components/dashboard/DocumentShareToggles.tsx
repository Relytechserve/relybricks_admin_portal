"use client";

import { useState } from "react";

export default function DocumentShareToggles({
  documentId,
  visibleToOwner,
  visibleToTenant,
  tenancyId,
  disabled,
  onUpdated,
}: {
  documentId: string;
  visibleToOwner: boolean;
  visibleToTenant: boolean;
  tenancyId?: string | null;
  disabled?: boolean;
  onUpdated?: (next: { visible_to_owner: boolean; visible_to_tenant: boolean; tenancy_id: string | null }) => void;
}) {
  const [saving, setSaving] = useState<"owner" | "tenant" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(kind: "owner" | "tenant") {
    setSaving(kind);
    setError(null);
    const payload =
      kind === "owner"
        ? { visible_to_owner: !visibleToOwner, tenancy_id: tenancyId ?? undefined }
        : { visible_to_tenant: !visibleToTenant, tenancy_id: tenancyId ?? undefined };
    try {
      const res = await fetch(`/api/property-documents/${documentId}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        document?: { visible_to_owner: boolean; visible_to_tenant: boolean; tenancy_id: string | null };
      };
      if (!res.ok || !data.document) {
        setError(data.error ?? "Could not update sharing.");
        return;
      }
      onUpdated?.(data.document);
    } catch {
      setError("Could not update sharing.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={disabled || saving !== null}
        onClick={() => void toggle("owner")}
        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
          visibleToOwner ? "bg-emerald-100 text-emerald-900" : "bg-stone-100 text-stone-600"
        } disabled:opacity-50`}
      >
        {saving === "owner" ? "Saving…" : visibleToOwner ? "Shared with owner" : "Share with owner"}
      </button>
      <button
        type="button"
        disabled={disabled || saving !== null}
        onClick={() => void toggle("tenant")}
        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
          visibleToTenant ? "bg-amber-100 text-amber-950" : "bg-stone-100 text-stone-600"
        } disabled:opacity-50`}
      >
        {saving === "tenant" ? "Saving…" : visibleToTenant ? "Shared with tenant" : "Share with tenant"}
      </button>
      {error ? <span className="text-[11px] text-red-600">{error}</span> : null}
    </div>
  );
}
