"use client";

import { useMemo, useState } from "react";
import PropertyPicker from "@/components/field/PropertyPicker";
import DocumentShareToggles from "@/components/dashboard/DocumentShareToggles";
import {
  formatDisplayDate,
  formatInr,
  monthLabel,
  portalStatusLabel,
  tenancyStatusLabel,
  type TenancyStatus,
} from "@/lib/tenants/lifecycle";
import type { PropertyDocumentRow, PropertyOption, RentQueueRow, TenancyListRow } from "@/lib/tenants/queries";

type Tab = "tenancies" | "rent";
type StatusFilter = "all" | TenancyStatus;
type RentFilter = "submitted" | "verified" | "rejected" | "all";

type DrawerState =
  | { mode: "create" }
  | { mode: "edit"; row: TenancyListRow }
  | null;

const emptyForm = {
  customer_property_id: "",
  full_name: "",
  email: "",
  phone: "",
  whatsapp: "",
  start_date: "",
  end_date: "",
  move_in_date: "",
  key_handover_date: "",
  rent_amount: "",
  rent_due_day: "",
  deposit_amount: "",
  lock_in_months: "",
  notice_months: "",
  status: "upcoming" as TenancyStatus,
  deposit_settled_at: "",
};

function statusBadge(status: string) {
  if (status === "active") return "bg-emerald-100 text-emerald-900";
  if (status === "upcoming") return "bg-sky-100 text-sky-900";
  if (status === "notice_given") return "bg-amber-100 text-amber-950";
  return "bg-stone-200 text-stone-700";
}

function portalBadge(status: string) {
  if (status === "active") return "bg-emerald-100 text-emerald-900";
  if (status === "invited") return "bg-amber-100 text-amber-950";
  return "bg-stone-100 text-stone-600";
}

export default function TenantsClient({
  initialTab = "tenancies",
  initialTenancies,
  initialProperties,
  initialRentQueue,
  initialError = null,
}: {
  initialTab?: Tab;
  initialTenancies: TenancyListRow[];
  initialProperties: PropertyOption[];
  initialRentQueue: RentQueueRow[];
  initialError?: string | null;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [tenancies, setTenancies] = useState(initialTenancies);
  const [properties] = useState(initialProperties);
  const [rentQueue, setRentQueue] = useState(initialRentQueue);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [rentFilter, setRentFilter] = useState<RentFilter>("submitted");
  const [rentMonth, setRentMonth] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [documents, setDocuments] = useState<PropertyDocumentRow[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; label: string } | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actingRentId, setActingRentId] = useState<string | null>(null);

  const filteredTenancies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenancies.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!q) return true;
      return [row.tenant_name, row.owner_name, row.property_address, row.tenant_email, row.tenant_phone]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [tenancies, search, statusFilter]);

  const filteredRent = useMemo(() => {
    return rentQueue.filter((row) => {
      if (rentFilter !== "all" && row.status !== rentFilter) return false;
      if (rentMonth && row.period_month !== `${rentMonth}-01`) return false;
      return true;
    });
  }, [rentQueue, rentFilter, rentMonth]);

  function openCreate() {
    setForm(emptyForm);
    setDocuments([]);
    setInviteLink(null);
    setDrawer({ mode: "create" });
  }

  async function openEdit(row: TenancyListRow) {
    setForm({
      customer_property_id: row.customer_property_id,
      full_name: row.tenant_name,
      email: row.tenant_email ?? "",
      phone: row.tenant_phone ?? "",
      whatsapp: row.tenant_whatsapp ?? "",
      start_date: row.start_date ?? "",
      end_date: row.end_date ?? "",
      move_in_date: row.move_in_date ?? "",
      key_handover_date: row.key_handover_date ?? "",
      rent_amount: row.rent_amount == null ? "" : String(row.rent_amount),
      rent_due_day: row.rent_due_day == null ? "" : String(row.rent_due_day),
      deposit_amount: row.deposit_amount == null ? "" : String(row.deposit_amount),
      lock_in_months: row.lock_in_months == null ? "" : String(row.lock_in_months),
      notice_months: row.notice_months == null ? "" : String(row.notice_months),
      status: row.status,
      deposit_settled_at: row.deposit_settled_at ? row.deposit_settled_at.slice(0, 10) : "",
    });
    setInviteLink(null);
    setDrawer({ mode: "edit", row });
    setDocsLoading(true);
    try {
      const res = await fetch(`/api/tenancies/${row.tenancy_id}`);
      const data = (await res.json()) as { documents?: PropertyDocumentRow[]; error?: string };
      setDocuments(data.documents ?? []);
    } catch {
      setDocuments([]);
    } finally {
      setDocsLoading(false);
    }
  }

  async function saveDrawer() {
    setSaving(true);
    setError(null);
    const payload = {
      ...form,
      rent_amount: form.rent_amount,
      rent_due_day: form.rent_due_day,
      deposit_amount: form.deposit_amount,
      lock_in_months: form.lock_in_months,
      notice_months: form.notice_months,
      deposit_settled_at: form.deposit_settled_at ? `${form.deposit_settled_at}T00:00:00+05:30` : null,
    };
    try {
      const res =
        drawer?.mode === "edit"
          ? await fetch(`/api/tenancies/${drawer.row.tenancy_id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            })
          : await fetch("/api/tenants", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
      const data = (await res.json()) as { error?: string; tenancies?: TenancyListRow[] };
      if (!res.ok) {
        setError(data.error ?? "Could not save tenancy.");
        return;
      }
      if (data.tenancies) setTenancies(data.tenancies);
      setDrawer(null);
      setNotice(drawer?.mode === "edit" ? "Tenancy updated." : "Tenancy created.");
    } catch {
      setError("Could not save tenancy.");
    } finally {
      setSaving(false);
    }
  }

  async function inviteTenant(row: TenancyListRow) {
    setInvitingId(row.tenant_id);
    setError(null);
    setInviteLink(null);
    try {
      const res = await fetch(`/api/tenants/${row.tenant_id}/invite`, { method: "POST" });
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        action_link?: string;
        invited_at?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not invite tenant.");
        return;
      }
      setTenancies((prev) =>
        prev.map((item) =>
          item.tenant_id === row.tenant_id
            ? { ...item, invited_at: data.invited_at ?? new Date().toISOString(), portal_status: item.activated_at ? "active" : "invited" }
            : item,
        ),
      );
      setInviteLink(data.action_link ?? null);
      setNotice(data.message ?? "Invite ready.");
    } catch {
      setError("Could not invite tenant.");
    } finally {
      setInvitingId(null);
    }
  }

  async function refreshRent(nextFilter = rentFilter, nextMonth = rentMonth) {
    const params = new URLSearchParams({ status: nextFilter === "all" ? "all" : nextFilter });
    if (nextMonth) params.set("month", `${nextMonth}-01`);
    const res = await fetch(`/api/rent-confirmations?${params.toString()}`);
    const data = (await res.json()) as { rentQueue?: RentQueueRow[]; error?: string };
    if (!res.ok) {
      setError(data.error ?? "Could not load rent queue.");
      return;
    }
    setRentQueue(data.rentQueue ?? []);
  }

  async function actOnRent(row: RentQueueRow, action: "verify" | "reject") {
    setActingRentId(row.id);
    setError(null);
    const previous = rentQueue;
    setRentQueue((current) =>
      current.map((item) =>
        item.id === row.id
          ? { ...item, status: action === "verify" ? "verified" : "rejected", owner_visible: action === "verify" }
          : item,
      ),
    );
    try {
      const res = await fetch(`/api/rent-confirmations/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason: action === "reject" ? rejectReason : null }),
      });
      const data = (await res.json()) as { error?: string; rentQueue?: RentQueueRow[] };
      if (!res.ok) {
        setRentQueue(previous);
        setError(data.error ?? "Could not update rent confirmation.");
        return;
      }
      if (data.rentQueue) setRentQueue(data.rentQueue);
      setRejectingId(null);
      setRejectReason("");
      setNotice(action === "verify" ? "Rent verified and receipt stored." : "Rent proof rejected.");
    } catch {
      setRentQueue(previous);
      setError("Could not update rent confirmation.");
    } finally {
      setActingRentId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#0f172a]">Tenants</h1>
          <p className="mt-1 text-sm text-stone-600">
            Manage tenancies, invite tenants to relybricks.com, and verify monthly rent.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#e18f0a] px-4 text-sm font-semibold text-[#0f172a]"
        >
          Add tenancy
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("tenancies")}
          className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === "tenancies" ? "bg-[#0f172a] text-white" : "bg-white text-stone-700 border border-stone-200"}`}
        >
          Tenancies
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("rent");
            void refreshRent();
          }}
          className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === "rent" ? "bg-[#0f172a] text-white" : "bg-white text-stone-700 border border-stone-200"}`}
        >
          Rent queue
        </button>
      </div>

      {error ? <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p> : null}
      {inviteLink ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-[#0f172a]">
          <p className="font-semibold">Invite link</p>
          <p className="mt-1 break-all text-xs">{inviteLink}</p>
          <button
            type="button"
            className="mt-2 text-xs font-semibold underline"
            onClick={() => void navigator.clipboard.writeText(inviteLink)}
          >
            Copy link
          </button>
        </div>
      ) : null}

      {tab === "tenancies" ? (
        <section className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tenant, owner, or address"
              className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm"
            />
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="upcoming">Upcoming</option>
              <option value="notice_given">Notice given</option>
              <option value="ended">Ended</option>
            </select>
          </div>

          {filteredTenancies.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
              No tenancies match this view. Add a tenancy to get started.
            </div>
          ) : (
            <div className="grid gap-3">
              {filteredTenancies.map((row) => (
                <article key={row.tenancy_id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-[#0f172a]">{row.tenant_name}</h2>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadge(row.status)}`}>
                          {tenancyStatusLabel(row.status)}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${portalBadge(row.portal_status)}`}>
                          {portalStatusLabel(row.portal_status)}
                        </span>
                      </div>
                      <p className="text-sm text-stone-700">
                        {row.owner_name} · {row.property_address}
                      </p>
                      <p className="text-sm text-stone-600">
                        {formatInr(row.rent_amount)} · due day {row.rent_due_day ?? "—"} · {formatDisplayDate(row.start_date)} to {formatDisplayDate(row.end_date)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void openEdit(row)}
                        className="rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={!row.tenant_email || invitingId === row.tenant_id}
                        onClick={() => void inviteTenant(row)}
                        className="rounded-xl bg-[#0f172a] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {invitingId === row.tenant_id ? "Inviting…" : "Invite to Tenant Portal"}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={rentFilter}
              onChange={(event) => {
                const next = event.target.value as RentFilter;
                setRentFilter(next);
                void refreshRent(next, rentMonth);
              }}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="submitted">Submitted</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
              <option value="all">All</option>
            </select>
            <input
              type="month"
              value={rentMonth}
              onChange={(event) => {
                setRentMonth(event.target.value);
                void refreshRent(rentFilter, event.target.value);
              }}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
            />
          </div>

          {filteredRent.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
              No rent confirmations in this queue.
            </div>
          ) : (
            <div className="grid gap-3">
              {filteredRent.map((row) => (
                <article key={row.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-col gap-3 lg:flex-row lg:justify-between">
                    <div>
                      <h2 className="font-semibold text-[#0f172a]">{row.tenant_name}</h2>
                      <p className="text-sm text-stone-700">{row.owner_name} · {row.property_address}</p>
                      <p className="text-sm text-stone-600">
                        {monthLabel(row.period_month)} · {formatInr(row.amount)} · UTR {row.utr_reference || "—"}
                      </p>
                      <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-stone-500">{row.status}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {row.screenshot_url ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              url: row.screenshot_url!,
                              label: row.screenshot_path?.toLowerCase().endsWith(".pdf")
                                ? "Payment proof PDF"
                                : "Payment proof",
                            })
                          }
                          className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                        >
                          Preview proof
                        </button>
                      ) : null}
                      {row.receipt_url ? (
                        <a
                          href={row.receipt_url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                        >
                          Receipt
                        </a>
                      ) : null}
                      {row.status !== "verified" ? (
                        <button
                          type="button"
                          disabled={actingRentId === row.id}
                          onClick={() => void actOnRent(row, "verify")}
                          className="rounded-xl bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          Verify
                        </button>
                      ) : null}
                      {row.status !== "rejected" ? (
                        <button
                          type="button"
                          onClick={() => setRejectingId(row.id)}
                          className="rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700"
                        >
                          Reject
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {rejectingId === row.id ? (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        value={rejectReason}
                        onChange={(event) => setRejectReason(event.target.value)}
                        placeholder="Optional reason for re-upload"
                        className="min-h-[44px] flex-1 rounded-xl border border-stone-300 px-3 text-sm"
                      />
                      <button
                        type="button"
                        disabled={actingRentId === row.id}
                        onClick={() => void actOnRent(row, "reject")}
                        className="rounded-xl bg-red-700 px-3 py-2 text-sm font-semibold text-white"
                      >
                        Request re-upload
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {drawer ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30">
          <button type="button" className="flex-1" aria-label="Close drawer" onClick={() => setDrawer(null)} />
          <aside className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#0f172a]">
                {drawer.mode === "create" ? "Add tenancy" : "Edit tenancy"}
              </h2>
              <button type="button" onClick={() => setDrawer(null)} className="text-sm text-stone-500">
                Close
              </button>
            </div>
            <div className="space-y-3">
              {drawer.mode === "create" ? (
                <PropertyPicker
                  properties={properties}
                  value={form.customer_property_id}
                  onChange={(id) => setForm((prev) => ({ ...prev, customer_property_id: id }))}
                  label="Property"
                  placeholder="Search owner or address"
                />
              ) : (
                <p className="text-sm text-stone-600">
                  {drawer.row.owner_name} · {drawer.row.property_address}
                </p>
              )}
              <label className="block text-sm">
                Tenant name
                <input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.full_name} onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  Email
                  <input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.email} onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))} />
                </label>
                <label className="block text-sm">
                  Phone
                  <input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.phone} onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))} />
                </label>
              </div>
              <label className="block text-sm">
                WhatsApp
                <input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.whatsapp} onChange={(e) => setForm((prev) => ({ ...prev, whatsapp: e.target.value }))} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">Start date<input type="date" className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.start_date} onChange={(e) => setForm((prev) => ({ ...prev, start_date: e.target.value }))} /></label>
                <label className="block text-sm">End date<input type="date" className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.end_date} onChange={(e) => setForm((prev) => ({ ...prev, end_date: e.target.value }))} /></label>
                <label className="block text-sm">Move-in<input type="date" className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.move_in_date} onChange={(e) => setForm((prev) => ({ ...prev, move_in_date: e.target.value }))} /></label>
                <label className="block text-sm">Key handover<input type="date" className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.key_handover_date} onChange={(e) => setForm((prev) => ({ ...prev, key_handover_date: e.target.value }))} /></label>
                <label className="block text-sm">Monthly rent<input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.rent_amount} onChange={(e) => setForm((prev) => ({ ...prev, rent_amount: e.target.value }))} /></label>
                <label className="block text-sm">Due day (1–28)<input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.rent_due_day} onChange={(e) => setForm((prev) => ({ ...prev, rent_due_day: e.target.value }))} /></label>
                <label className="block text-sm">Deposit<input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.deposit_amount} onChange={(e) => setForm((prev) => ({ ...prev, deposit_amount: e.target.value }))} /></label>
                <label className="block text-sm">Lock-in months<input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.lock_in_months} onChange={(e) => setForm((prev) => ({ ...prev, lock_in_months: e.target.value }))} /></label>
                <label className="block text-sm">Notice months<input className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.notice_months} onChange={(e) => setForm((prev) => ({ ...prev, notice_months: e.target.value }))} /></label>
                <label className="block text-sm">
                  Status
                  <select className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.status} onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as TenancyStatus }))}>
                    <option value="upcoming">Upcoming</option>
                    <option value="active">Active</option>
                    <option value="notice_given">Notice given</option>
                    <option value="ended">Ended</option>
                  </select>
                </label>
              </div>
              <label className="block text-sm">
                Deposit settled
                <input type="date" className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3" value={form.deposit_settled_at} onChange={(e) => setForm((prev) => ({ ...prev, deposit_settled_at: e.target.value }))} />
              </label>
              {drawer.mode === "edit" ? (
                <div className="rounded-xl border border-stone-200 p-3">
                  <p className="text-sm font-semibold text-[#0f172a]">Property documents</p>
                  {docsLoading ? <p className="mt-2 text-xs text-stone-500">Loading documents…</p> : null}
                  <ul className="mt-2 space-y-2">
                    {documents.map((doc) => (
                      <li key={doc.id} className="space-y-1">
                        <p className="truncate text-sm">{doc.file_name}</p>
                        <DocumentShareToggles
                          documentId={doc.id}
                          visibleToOwner={doc.visible_to_owner}
                          visibleToTenant={doc.visible_to_tenant}
                          tenancyId={drawer.row.tenancy_id}
                          onUpdated={(next) =>
                            setDocuments((prev) =>
                              prev.map((item) => (item.id === doc.id ? { ...item, ...next } : item)),
                            )
                          }
                        />
                      </li>
                    ))}
                    {!docsLoading && documents.length === 0 ? (
                      <li className="text-xs text-stone-500">No documents on this property yet.</li>
                    ) : null}
                  </ul>
                </div>
              ) : null}
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveDrawer()}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#0f172a] text-sm font-semibold text-white disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save tenancy"}
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {lightbox ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <button type="button" className="absolute inset-0" aria-label="Close preview" onClick={() => setLightbox(null)} />
          <div className="relative max-h-[90vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-3">
            <p className="mb-2 text-sm font-semibold">{lightbox.label}</p>
            {lightbox.label.toLowerCase().includes("pdf") || lightbox.url.toLowerCase().includes(".pdf") ? (
              <iframe title={lightbox.label} src={lightbox.url} className="h-[70vh] w-full rounded-xl" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lightbox.url} alt={lightbox.label} className="max-h-[70vh] w-full object-contain" />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
