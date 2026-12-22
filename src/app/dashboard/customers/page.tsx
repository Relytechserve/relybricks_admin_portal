 "use client";

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
 import Link from "next/link";
 import { useRouter, useSearchParams } from "next/navigation";
 import { createClient } from "@/lib/supabase";
import {
  buildBillingUnits,
  customerHasOverdueRenewalBilling,
  customerHasRenewalDueWithinDays,
  earliestNextRenewalForCustomer,
  maxRenewalDateByCustomerProperty,
} from "@/lib/renewal-insights";
import {
  buildPaidCustomerIds,
  getCustomerListPaymentStatus,
} from "@/lib/customer-payment-status";

 type CustomerRow = {
   id: string;
   name: string;
   email: string;
   status: string;
   plan_type: string | null;
  segment: string | null;
  lifecycle_stage: string | null;
  payment_status: string | null;
   subscription_date: string | null;
   renewal_date: string | null;
   next_renewal_date: string | null;
   renewal_status: string | null;
   package_revenue: number | null;
   billed_amount: number | null;
   customer_location: string | null;
   property_type: string | null;
   property_status: string | null;
   created_at: string | null;
   updated_at?: string | null;
 };

 type CustomerPropertyInsightRow = {
   id: string;
   customer_id: string;
   subscription_date: string | null;
   next_renewal_date: string | null;
   package_revenue: number | null;
   property_status?: string | null;
 };

 type Filters = {
   search: string;
   status: string;
   plan: string;
   paymentStatus: string;
  lifecycleStage: string;
   customerLocation: string;
   registeredFrom: string;
   registeredTo: string;
   renewalFrom: string;
   renewalTo: string;
 };

type CreateCustomerForm = {
  name: string;
  email: string;
  password: string;
  phone: string;
  whatsapp: string;
  preferred_contact: "" | "email" | "whatsapp" | "both";
};

type SortKey =
  | "lastUpdated"
  | "name"
  | "email"
  | "status"
  | "plan"
  | "registration"
  | "nextRenewal"
  | "payment";

 /** Paid when subscription year is paid, a payment/renewal txn exists, or billed_amount > 0. */
 function getPaymentStatus(
   customer: CustomerRow,
   paidCustomerIds: Set<string>,
 ): "paid" | "unpaid" {
   return getCustomerListPaymentStatus(customer, paidCustomerIds);
 }

 function isCustomerInactive(customer: CustomerRow): boolean {
   return (customer.status ?? "").trim().toLowerCase() === "inactive";
 }

 function isCustomerActive(customer: CustomerRow): boolean {
   return (customer.status ?? "").trim().toLowerCase() === "active";
 }

 function CustomersPageContent() {
   const [customers, setCustomers] = useState<CustomerRow[]>([]);
   const [propertyRows, setPropertyRows] = useState<CustomerPropertyInsightRow[]>([]);
   const [maxRenewalByUnit, setMaxRenewalByUnit] = useState<Record<string, string>>({});
   const [paidCustomerIds, setPaidCustomerIds] = useState<Set<string>>(() => new Set());
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState<string | null>(null);
   const [filters, setFilters] = useState<Filters>({
     search: "",
     status: "all",
     plan: "all",
     paymentStatus: "all",
    lifecycleStage: "all",
     customerLocation: "all",
     registeredFrom: "",
     registeredTo: "",
     renewalFrom: "",
     renewalTo: "",
   });
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({
    key: "lastUpdated",
    direction: "desc",
  });
  const [createForm, setCreateForm] = useState<CreateCustomerForm>({
    name: "",
    email: "",
    password: "",
    phone: "",
    whatsapp: "",
    preferred_contact: "",
  });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
   const router = useRouter();
   const searchParams = useSearchParams();
   const renewalParam = searchParams?.get("renewal");
   const renewalSegment =
     renewalParam === "soon" ? "soon" : renewalParam === "overdue" ? "overdue" : "all";

   useEffect(() => {
     const supabase = createClient();

     async function load() {
       setLoading(true);
       setError(null);

       const {
         data: { user },
       } = await supabase.auth.getUser();

      if (!user) {
        setLoading(false);
        router.push("/login");
        return;
      }

      const baseColumns = [
        "id",
        "name",
        "email",
        "status",
        "plan_type",
        "subscription_date",
        "renewal_date",
        "next_renewal_date",
        "renewal_status",
        "package_revenue",
        "billed_amount",
        "property_type",
        "property_status",
        "created_at",
      ];
      const optionalColumns = [
        "segment",
        "lifecycle_stage",
        "payment_status",
        "updated_at",
        "customer_location",
      ];
      const allColumns = [...baseColumns, ...optionalColumns];

      let data: CustomerRow[] | null = null;

      const { data: fullData, error: fullError } = await supabase
        .from("customers")
        .select(allColumns.join(", "))
        .is("archived_at", null);

      if (fullError) {
        const { data: fallbackData, error: fallbackError } = await supabase
          .from("customers")
          .select(baseColumns.join(", "))
          .is("archived_at", null);
        if (fallbackError) {
          setError("Failed to load customers.");
          setLoading(false);
          return;
        }
        data = (fallbackData ?? []).map((row) => ({
          ...(row as unknown as CustomerRow),
          customer_location: null,
        })) as CustomerRow[];
      } else {
        data = (fullData ?? []) as unknown as CustomerRow[];
      }

      const activeList = data ?? [];
      const activeIds = new Set(activeList.map((c) => c.id));
      setCustomers(activeList);

      const [propRes, renewalRes, txRes, renewalStatusRes] = await Promise.all([
        supabase
          .from("customer_properties")
          .select("id, customer_id, subscription_date, next_renewal_date, package_revenue, property_status")
          .limit(20000),
        supabase
          .from("transactions")
          .select("customer_id, customer_property_id, date")
          .eq("type", "renewal")
          .limit(20000),
        supabase
          .from("transactions")
          .select("customer_id, customer_property_id, type, amount, subscription_renewal_year")
          .limit(50000),
        supabase
          .from("property_renewal_year_status")
          .select("customer_property_id, subscription_year, is_paid")
          .limit(50000),
      ]);
      const propertyRowsFiltered = (propRes.data ?? []).filter((p) =>
        activeIds.has(p.customer_id),
      ) as CustomerPropertyInsightRow[];
      setPropertyRows(propertyRowsFiltered);
      setMaxRenewalByUnit(
        maxRenewalDateByCustomerProperty(
          (renewalRes.data ?? []).filter((t) => activeIds.has(t.customer_id)) as {
            customer_id: string;
            customer_property_id: string | null;
            date: string;
          }[],
        ),
      );
      const propIdSet = new Set(propertyRowsFiltered.map((p) => p.id));
      setPaidCustomerIds(
        buildPaidCustomerIds({
          propertyRows: propertyRowsFiltered.map((p) => ({ id: p.id, customer_id: p.customer_id })),
          renewalStatusRows: (renewalStatusRes.data ?? []).filter((r) =>
            propIdSet.has(r.customer_property_id),
          ) as {
            customer_property_id: string;
            subscription_year: number;
            is_paid: boolean;
          }[],
          transactions: (txRes.data ?? []).filter((t) => activeIds.has(t.customer_id)) as {
            customer_id: string;
            customer_property_id: string | null;
            type: string;
            amount: number | null;
            subscription_renewal_year: number | null;
          }[],
        }),
      );

      setLoading(false);
     }

     load();
   }, [router]);

   const uniqueCustomerLocations = useMemo(
     () =>
       Array.from(
         new Set(
           customers
             .map((c) => c.customer_location)
             .filter((c): c is string => Boolean(c)),
         ),
       ).sort((a, b) => a.localeCompare(b)),
     [customers],
   );

  const billingUnits = useMemo(
    () => buildBillingUnits(customers, propertyRows),
    [customers, propertyRows],
  );

  function compareStrings(a: string | null | undefined, b: string | null | undefined) {
    const av = (a ?? "").toLowerCase();
    const bv = (b ?? "").toLowerCase();
    if (av < bv) return -1;
    if (av > bv) return 1;
    return 0;
  }

  function compareDates(a: string | null | undefined, b: string | null | undefined) {
    const av = a ?? "";
    const bv = b ?? "";
    if (av < bv) return -1;
    if (av > bv) return 1;
    return 0;
  }

  const filteredCustomers = useMemo(() => {
    const result = customers.filter((c) => {
       if (renewalSegment === "soon") {
         if (!customerHasRenewalDueWithinDays(c.id, billingUnits, 30)) return false;
       }
       if (renewalSegment === "overdue") {
         if (!customerHasOverdueRenewalBilling(c.id, billingUnits, maxRenewalByUnit)) {
           return false;
         }
       }

       if (
         filters.search &&
         !`${c.name} ${c.email}`.toLowerCase().includes(filters.search.toLowerCase())
       ) {
         return false;
       }

       if (filters.status !== "all" && c.status !== filters.status) {
         return false;
       }

       if (filters.plan !== "all" && c.plan_type !== filters.plan) {
         return false;
       }

      if (
        filters.lifecycleStage !== "all" &&
        c.lifecycle_stage !== filters.lifecycleStage
      ) {
        return false;
      }

       if (filters.paymentStatus !== "all") {
         const status = getPaymentStatus(c, paidCustomerIds);
         if (filters.paymentStatus === "paid" && status !== "paid") return false;
         if (filters.paymentStatus === "unpaid" && status !== "unpaid") return false;
       }

       if (
         filters.customerLocation !== "all" &&
         c.customer_location !== filters.customerLocation
       ) {
         return false;
       }

       if (filters.registeredFrom) {
         const created = c.subscription_date ?? c.created_at;
         if (!created || created < filters.registeredFrom) {
           return false;
         }
       }

       if (filters.registeredTo) {
         const created = c.subscription_date ?? c.created_at;
         if (!created || created > filters.registeredTo) {
           return false;
         }
       }

       if (filters.renewalFrom || filters.renewalTo) {
         const unitDates = billingUnits
           .filter((u) => u.customerId === c.id)
           .map((u) => u.next_renewal_date)
           .filter((d): d is string => Boolean(d));
         if (unitDates.length === 0) return false;
         const anyInRange = unitDates.some((d) => {
           if (filters.renewalFrom && d < filters.renewalFrom) return false;
           if (filters.renewalTo && d > filters.renewalTo) return false;
           return true;
         });
         if (!anyInRange) return false;
       }

      return true;
    });

    const sorted = [...result].sort((a, b) => {
      let cmp = 0;
      switch (sort.key) {
        case "lastUpdated": {
          const aDate = a.updated_at ?? a.subscription_date ?? a.created_at;
          const bDate = b.updated_at ?? b.subscription_date ?? b.created_at;
          cmp = compareDates(aDate, bDate);
          break;
        }
        case "name":
          cmp = compareStrings(a.name, b.name);
          break;
        case "email":
          cmp = compareStrings(a.email, b.email);
          break;
        case "status":
          cmp = compareStrings(a.status, b.status);
          break;
        case "plan":
          cmp = compareStrings(a.plan_type, b.plan_type);
          break;
        case "registration": {
          const aReg = a.subscription_date ?? a.created_at;
          const bReg = b.subscription_date ?? b.created_at;
          cmp = compareDates(aReg, bReg);
          break;
        }
        case "nextRenewal": {
          const aNext = earliestNextRenewalForCustomer(a.id, billingUnits) ?? a.next_renewal_date;
          const bNext = earliestNextRenewalForCustomer(b.id, billingUnits) ?? b.next_renewal_date;
          cmp = compareDates(aNext, bNext);
          break;
        }
        case "payment": {
          const aPay = getPaymentStatus(a, paidCustomerIds);
          const bPay = getPaymentStatus(b, paidCustomerIds);
          cmp = compareStrings(aPay, bPay);
          break;
        }
        default:
          cmp = 0;
      }
      return sort.direction === "asc" ? cmp : -cmp;
    });

    return sorted;
  }, [
    customers,
    billingUnits,
    filters,
    sort,
    renewalSegment,
    maxRenewalByUnit,
    paidCustomerIds,
  ]);

  function handleSort(key: SortKey) {
    setSort((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { key, direction: "asc" },
    );
  }

  function renderSortIndicator(key: SortKey) {
    if (sort.key !== key) return null;
    return <span className="ml-1 text-[10px]">{sort.direction === "asc" ? "▲" : "▼"}</span>;
  }

  async function handleCreateCustomer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    setCreateSuccess(null);

    try {
      const response = await fetch("/api/customers/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createForm),
      });

      const result = (await response.json()) as {
        error?: string;
        customer?: { id: string; name: string; email: string; status: string };
      };

      if (!response.ok || !result.customer) {
        setCreateError(result.error ?? "Failed to create customer account.");
        return;
      }

      const customerRow: CustomerRow = {
        id: result.customer.id,
        name: result.customer.name,
        email: result.customer.email,
        status: result.customer.status,
        plan_type: null,
        segment: null,
        lifecycle_stage: "active",
        payment_status: null,
        subscription_date: null,
        renewal_date: null,
        next_renewal_date: null,
        renewal_status: null,
        package_revenue: null,
        billed_amount: null,
        customer_location: null,
        property_type: null,
        property_status: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      setCustomers((prev) => [customerRow, ...prev]);
      setCreateForm({
        name: "",
        email: "",
        password: "",
        phone: "",
        whatsapp: "",
        preferred_contact: "",
      });
      setCreateSuccess("Customer account created. Open the customer, add a property, then use Start Onboarding.");
    } catch {
      setCreateError("Failed to create customer account.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4 flex-wrap">
        <h2 className="text-lg font-semibold text-stone-900">Customers</h2>
        {!loading && !error && customers.length > 0 && (
          <p className="text-sm text-stone-500">
            Showing{" "}
            <span className="font-medium text-stone-900">
              {filteredCustomers.length}
            </span>{" "}
            of{" "}
            <span className="font-medium text-stone-900">{customers.length}</span>{" "}
            customers
          </p>
        )}
      </div>

      {renewalSegment === "soon" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900">
          <span>
            Filter: <strong>Renewal due in the next 30 days</strong> (next renewal date between today and
            today + 30 days).
          </span>
          <Link
            href="/dashboard/customers"
            className="shrink-0 text-violet-700 font-medium hover:underline"
          >
            Clear filter
          </Link>
        </div>
      )}
      {renewalSegment === "overdue" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900">
          <span>
            Filter: <strong>Renewal overdue</strong> — Active customers whose next renewal date is before
            today and who have no renewal transaction on or after that due date.
          </span>
          <Link
            href="/dashboard/customers"
            className="shrink-0 text-orange-800 font-medium hover:underline"
          >
            Clear filter
          </Link>
        </div>
      )}

      <section className="mt-6 bg-white rounded-xl border border-stone-200 p-4">
        <h3 className="text-sm font-semibold text-stone-900">Create new customer account</h3>
        <form onSubmit={handleCreateCustomer} className="mt-4 grid gap-3 md:grid-cols-3">
          <input
            type="text"
            placeholder="Full name"
            required
            value={createForm.name}
            onChange={(event) =>
              setCreateForm((prev) => ({ ...prev, name: event.target.value }))
            }
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="email"
            placeholder="Email"
            required
            value={createForm.email}
            onChange={(event) =>
              setCreateForm((prev) => ({ ...prev, email: event.target.value }))
            }
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="password"
            placeholder="Temporary password (min 8 chars)"
            required
            minLength={8}
            value={createForm.password}
            onChange={(event) =>
              setCreateForm((prev) => ({ ...prev, password: event.target.value }))
            }
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="tel"
            placeholder="Phone (optional)"
            value={createForm.phone}
            onChange={(event) =>
              setCreateForm((prev) => ({ ...prev, phone: event.target.value }))
            }
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="tel"
            placeholder="WhatsApp (optional)"
            value={createForm.whatsapp}
            onChange={(event) =>
              setCreateForm((prev) => ({ ...prev, whatsapp: event.target.value }))
            }
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <select
            value={createForm.preferred_contact}
            onChange={(event) =>
              setCreateForm((prev) => ({
                ...prev,
                preferred_contact: event.target.value as CreateCustomerForm["preferred_contact"],
              }))
            }
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Preferred contact (optional)</option>
            <option value="email">Email</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="both">Email & WhatsApp</option>
          </select>
          <div className="md:col-span-3 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-60"
            >
              {creating ? "Creating..." : "Create customer account"}
            </button>
            {createSuccess && <p className="text-sm text-emerald-700">{createSuccess}</p>}
            {createError && <p className="text-sm text-red-600">{createError}</p>}
          </div>
        </form>
      </section>

      {/* Filters: always visible so layout is stable */}
      <div
        className={`mt-6 bg-white rounded-xl border border-stone-200 p-4 ${loading ? "opacity-60 pointer-events-none" : ""}`}
      >
           <div className="grid gap-3 md:grid-cols-4 lg:grid-cols-6">
             <div className="md:col-span-2">
               <label className="block text-xs font-medium text-stone-600 mb-1">
                 Search
               </label>
               <input
                 type="text"
                 value={filters.search}
                 onChange={(event) =>
                   setFilters((prev) => ({ ...prev, search: event.target.value }))
                 }
                 placeholder="Search by name or email"
                 className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
               />
             </div>
             <div>
               <label className="block text-xs font-medium text-stone-600 mb-1">
                 Status
               </label>
               <select
                 value={filters.status}
                 onChange={(event) =>
                   setFilters((prev) => ({ ...prev, status: event.target.value }))
                 }
                 className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
               >
                 <option value="all">All</option>
                 <option value="Active">Active</option>
                 <option value="Inactive">Inactive</option>
                 <option value="Prospect">Prospect</option>
               </select>
             </div>
             <div>
               <label className="block text-xs font-medium text-stone-600 mb-1">
                 Plan
               </label>
               <select
                 value={filters.plan}
                 onChange={(event) =>
                   setFilters((prev) => ({ ...prev, plan: event.target.value }))
                 }
                 className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
               >
                 <option value="all">All</option>
                 <option value="Basic">Basic</option>
                 <option value="Gold">Gold</option>
                 <option value="Premium">Premium</option>
                 <option value="Custom">Custom</option>
               </select>
             </div>
             <div>
               <label className="block text-xs font-medium text-stone-600 mb-1">
                 Payment status
               </label>
               <select
                 value={filters.paymentStatus}
                 onChange={(event) =>
                   setFilters((prev) => ({
                     ...prev,
                     paymentStatus: event.target.value,
                   }))
                 }
                 className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
               >
                 <option value="all">All</option>
                 <option value="paid">Paid</option>
                 <option value="unpaid">Not paid</option>
               </select>
             </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">
                Lifecycle stage
              </label>
              <select
                value={filters.lifecycleStage}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    lifecycleStage: event.target.value,
                  }))
                }
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All</option>
                <option value="lead">Lead</option>
                <option value="prospect">Prospect</option>
                <option value="active">Active</option>
                <option value="churn_risk">Churn risk</option>
                <option value="churned">Churned</option>
              </select>
            </div>
             <div>
               <label className="block text-xs font-medium text-stone-600 mb-1">
                 Customer location
               </label>
               <select
                 value={filters.customerLocation}
                 onChange={(event) =>
                   setFilters((prev) => ({
                     ...prev,
                     customerLocation: event.target.value,
                   }))
                 }
                 className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
               >
                 <option value="all">All</option>
                 {uniqueCustomerLocations.map((loc) => (
                   <option key={loc} value={loc}>
                     {loc}
                   </option>
                 ))}
               </select>
             </div>
             <div className="md:col-span-2 lg:col-span-2">
               <label className="block text-xs font-medium text-stone-600 mb-1">
                 Registration date
               </label>
               <div className="flex gap-2">
                 <input
                   type="date"
                   value={filters.registeredFrom}
                   onChange={(event) =>
                     setFilters((prev) => ({
                       ...prev,
                       registeredFrom: event.target.value,
                     }))
                   }
                   className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                 />
                 <input
                   type="date"
                   value={filters.registeredTo}
                   onChange={(event) =>
                     setFilters((prev) => ({
                       ...prev,
                       registeredTo: event.target.value,
                     }))
                   }
                   className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                 />
               </div>
             </div>
             <div className="md:col-span-2 lg:col-span-2">
               <label className="block text-xs font-medium text-stone-600 mb-1">
                 Next renewal date
               </label>
               <div className="flex gap-2">
                 <input
                   type="date"
                   value={filters.renewalFrom}
                   onChange={(event) =>
                     setFilters((prev) => ({
                       ...prev,
                       renewalFrom: event.target.value,
                     }))
                   }
                   className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                 />
                 <input
                   type="date"
                   value={filters.renewalTo}
                   onChange={(event) =>
                     setFilters((prev) => ({
                       ...prev,
                       renewalTo: event.target.value,
                     }))
                   }
                   className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                 />
               </div>
             </div>
           </div>
      </div>

      {loading && (
        <p className="mt-6 text-stone-500" aria-live="polite">
          Loading customers…
        </p>
      )}
       {!loading && error && (
         <div className="mt-6 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
           {error}
         </div>
       )}
       {!loading && !error && customers.length === 0 && (
         <p className="mt-6 text-stone-500">No customers found.</p>
       )}
      {!loading && !error && customers.length > 0 && (
        <div className="mt-4 bg-white rounded-xl border border-stone-200 overflow-hidden">
          <div className="w-full overflow-x-auto">
          <table className="min-w-[640px] text-left text-xs sm:text-sm">
             <thead className="bg-stone-50 border-b border-stone-200">
               <tr>
                <th className="px-3 py-2 font-medium text-stone-900">
                  <button
                    type="button"
                    onClick={() => handleSort("name")}
                    className="inline-flex items-center"
                  >
                    Name
                    {renderSortIndicator("name")}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-stone-900">
                  <button
                    type="button"
                    onClick={() => handleSort("email")}
                    className="inline-flex items-center"
                  >
                    Email
                    {renderSortIndicator("email")}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-stone-900">
                  <button
                    type="button"
                    onClick={() => handleSort("status")}
                    className="inline-flex items-center"
                  >
                    Status
                    {renderSortIndicator("status")}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-stone-900">Occupancy</th>
                <th className="px-3 py-2 font-medium text-stone-900">
                  <button
                    type="button"
                    onClick={() => handleSort("plan")}
                    className="inline-flex items-center"
                  >
                    Plan / location
                    {renderSortIndicator("plan")}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-stone-900">
                  <button
                    type="button"
                    onClick={() => handleSort("registration")}
                    className="inline-flex items-center"
                  >
                    Registration
                    {renderSortIndicator("registration")}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-stone-900">
                  <button
                    type="button"
                    onClick={() => handleSort("nextRenewal")}
                    className="inline-flex items-center"
                  >
                    Next renewal
                    {renderSortIndicator("nextRenewal")}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-stone-900">
                  <button
                    type="button"
                    onClick={() => handleSort("payment")}
                    className="inline-flex items-center"
                  >
                    Payment
                    {renderSortIndicator("payment")}
                  </button>
                </th>
               </tr>
             </thead>
             <tbody>
               {filteredCustomers.map((c) => {
                 const paymentStatus = getPaymentStatus(c, paidCustomerIds);
                 const inactiveRow = isCustomerInactive(c);
                 const activeUnpaidRow =
                   !inactiveRow && isCustomerActive(c) && paymentStatus === "unpaid";
                 const registrationDate =
                   c.subscription_date ??
                   c.created_at ??
                   "";
                 const nextRenewalDate =
                   earliestNextRenewalForCustomer(c.id, billingUnits) ?? c.next_renewal_date ?? "";

                 return (
                   <tr
                     key={c.id}
                     className={
                       inactiveRow
                         ? "border-b border-red-100 bg-red-50/90 hover:bg-red-50 cursor-pointer"
                         : activeUnpaidRow
                           ? "border-b border-amber-100 bg-amber-50/90 hover:bg-amber-50 cursor-pointer"
                           : "border-b border-stone-100 hover:bg-stone-50 cursor-pointer"
                     }
                     onClick={() =>
                       router.push(
                         `/dashboard/customers/${encodeURIComponent(c.id)}`,
                       )
                     }
                   >
                     <td className="px-3 py-2">
                       <Link
                         href={`/dashboard/customers/${encodeURIComponent(c.id)}`}
                         className="text-blue-600 hover:underline"
                         onClick={(event) => event.stopPropagation()}
                       >
                         {c.name}
                       </Link>
                     </td>
                     <td className="px-3 py-2 text-sm text-stone-700">
                       {c.email}
                     </td>
                     <td className="px-3 py-2">
                       <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                         {c.status}
                       </span>
                     </td>
                     <td className="px-3 py-2 text-xs text-stone-700">
                       {(() => {
                         const props = propertyRows.filter((row) => row.customer_id === c.id);
                         if (props.length === 0) return "No property";
                         const occupied = props.filter((row) => row.property_status === "Occupied").length;
                         const vacant = props.filter((row) => row.property_status === "Vacant").length;
                         const parts = [];
                         if (occupied) parts.push(`${occupied} Occupied`);
                         if (vacant) parts.push(`${vacant} Vacant`);
                         return parts.join(" · ") || `${props.length} property`;
                       })()}
                     </td>
                     <td className="px-3 py-2 text-sm text-stone-700">
                       <div className="flex flex-col gap-0.5">
                         <span>{c.plan_type ?? "—"}</span>
                         <span className="text-xs text-stone-500">
                           {c.customer_location ?? "Location not set"}
                         </span>
                       </div>
                     </td>
                     <td className="px-3 py-2 text-sm text-stone-700">
                       {registrationDate || "—"}
                     </td>
                     <td className="px-4 py-3 text-sm text-stone-700">
                       {nextRenewalDate || "—"}
                     </td>
                     <td className="px-3 py-2">
                       <span
                         className={
                           paymentStatus === "paid"
                             ? "inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-100"
                             : "inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 border border-amber-100"
                         }
                       >
                         {paymentStatus === "paid" ? "Paid" : "Not paid"}
                       </span>
                     </td>
                   </tr>
                 );
               })}
             </tbody>
          </table>
          </div>
         </div>
       )}
     </div>
   );
 }

export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <div className="mt-6 text-stone-500" aria-live="polite">
          Loading customers…
        </div>
      }
    >
      <CustomersPageContent />
    </Suspense>
  );
}

