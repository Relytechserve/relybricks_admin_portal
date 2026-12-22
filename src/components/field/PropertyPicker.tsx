"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { fieldControl } from "@/components/field/field-classes";
import {
  occupancyBadge,
  propertyMatchesQuery,
  propertyPrimaryLabel,
  propertySecondaryLine,
  type PropertyLabelSource,
} from "@/lib/field/property-label";

export type PropertyPickerOption = PropertyLabelSource & { id: string };

export default function PropertyPicker({
  properties,
  value,
  onChange,
  label = "Property",
  placeholder = "Select a property",
  allowClear = true,
  disabled = false,
}: {
  properties: PropertyPickerOption[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [mobile, setMobile] = useState(false);

  const selected = properties.find((property) => property.id === value) ?? null;
  const filtered = useMemo(
    () => properties.filter((property) => propertyMatchesQuery(property, query)),
    [properties, query],
  );

  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const sync = () => setMobile(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20);
    const previousOverflow = document.body.style.overflow;
    if (mobile) document.body.style.overflow = "hidden";

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    }
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [open, mobile]);

  function choose(id: string) {
    onChange(id);
    setOpen(false);
  }

  const panel = (
    <div
      className={
        mobile
          ? "fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border border-slate-200 bg-white p-3 shadow-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          : "absolute left-0 right-0 z-30 mt-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg"
      }
    >
      {mobile ? <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-300" /> : null}
      <div className="flex items-center gap-2">
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((index) => Math.min(filtered.length - 1, index + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((index) => Math.max(0, index - 1));
            } else if (event.key === "Enter" && filtered[activeIndex]) {
              event.preventDefault();
              choose(filtered[activeIndex].id);
            }
          }}
          placeholder="Search owner, area, city, flat, address"
          aria-label="Search properties"
          className={fieldControl}
        />
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 text-lg font-semibold"
          aria-label="Close property picker"
        >
          ×
        </button>
      </div>
      <ul id={listId} role="listbox" className="mt-2 max-h-72 overflow-y-auto overflow-x-hidden">
        {filtered.length === 0 ? (
          <li className="px-3 py-4 text-sm text-slate-500">No properties match that search.</li>
        ) : (
          filtered.map((property, index) => {
            const occupancy = occupancyBadge(property);
            const vacant = occupancy.startsWith("Vacant");
            return (
              <li key={property.id} role="option" aria-selected={property.id === value}>
                <button
                  type="button"
                  onClick={() => choose(property.id)}
                  className={`w-full min-w-0 rounded-xl px-3 py-2 text-left min-h-[44px] ${
                    property.id === value || index === activeIndex ? "bg-amber-50" : "hover:bg-slate-50"
                  }`}
                >
                  <span className="block truncate font-semibold text-slate-900">
                    {propertyPrimaryLabel(property)}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="break-words">{propertySecondaryLine(property)}</span>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${
                        vacant ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"
                      }`}
                    >
                      {occupancy}
                    </span>
                  </span>
                  {property.full_address ? (
                    <span className="mt-1 block break-words text-xs text-slate-500">
                      {property.full_address}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );

  return (
    <div ref={rootRef} className="relative min-w-0">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((current) => !current)}
          className={`${fieldControl} flex min-w-0 flex-1 items-center justify-between gap-2 text-left`}
        >
          {selected ? (
            <span className="min-w-0">
              <span className="block truncate font-semibold">{propertyPrimaryLabel(selected)}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="truncate">{propertySecondaryLine(selected)}</span>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${
                    occupancyBadge(selected).startsWith("Vacant")
                      ? "bg-amber-100 text-amber-900"
                      : "bg-emerald-100 text-emerald-900"
                  }`}
                >
                  {occupancyBadge(selected)}
                </span>
              </span>
            </span>
          ) : (
            <span className="text-slate-500">{placeholder}</span>
          )}
          <span className="shrink-0 text-slate-400" aria-hidden>
            ▾
          </span>
        </button>
        {allowClear && selected ? (
          <button
            type="button"
            onClick={() => onChange("")}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 text-lg font-semibold"
            aria-label="Clear property"
          >
            ×
          </button>
        ) : null}
      </div>
      {open ? (
        mobile ? (
          <div className="fixed inset-0 z-40 bg-slate-900/40" onClick={() => setOpen(false)}>
            <div onClick={(event) => event.stopPropagation()}>{panel}</div>
          </div>
        ) : (
          panel
        )
      ) : null}
    </div>
  );
}
