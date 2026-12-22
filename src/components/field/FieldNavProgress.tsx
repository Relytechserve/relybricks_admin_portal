"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export default function FieldNavProgress() {
  const pathname = usePathname();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setPending(false);
  }, [pathname]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      const link = target?.closest("a");
      if (!link) return;
      const href = link.getAttribute("href");
      if (!href || href.startsWith("http") || href.startsWith("tel:") || href.startsWith("mailto:")) return;
      if (link.target === "_blank") return;
      const next = href.split("#")[0];
      if (!next || next === pathname) return;
      setPending(true);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [pathname]);

  if (!pending) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top,0px)] z-50 h-0.5 overflow-hidden bg-amber-200/40">
      <div className="h-full w-1/2 animate-pulse bg-[#e18f0a]" />
    </div>
  );
}
