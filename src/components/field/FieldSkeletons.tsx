import FieldShell from "@/components/field/FieldShell";

function Bone({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-xl bg-slate-200 ${className}`} />;
}

export function FieldListSkeleton({
  title,
  subtitle,
  cards = 4,
}: {
  title: string;
  subtitle?: string;
  cards?: number;
}) {
  return (
    <FieldShell title={title} subtitle={subtitle}>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <Bone className="h-20" />
        <Bone className="h-20" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: cards }).map((_, index) => (
          <div key={index} className="rounded-2xl border border-slate-200 bg-white p-4">
            <Bone className="h-3 w-24" />
            <Bone className="mt-3 h-5 w-3/4" />
            <Bone className="mt-3 h-4 w-full" />
            <Bone className="mt-2 h-3 w-1/2" />
          </div>
        ))}
      </div>
    </FieldShell>
  );
}

export function FieldDetailSkeleton({ title }: { title: string }) {
  return (
    <FieldShell title={title} subtitle="Loading details">
      <Bone className="h-4 w-24" />
      <div className="mt-3 space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <Bone className="h-5 w-2/3" />
          <Bone className="mt-3 h-4 w-full" />
          <Bone className="mt-2 h-4 w-1/2" />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <Bone className="h-5 w-32" />
          <Bone className="mt-3 h-24 w-full" />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <Bone className="h-5 w-28" />
          <Bone className="mt-3 h-16 w-full" />
        </div>
      </div>
    </FieldShell>
  );
}
