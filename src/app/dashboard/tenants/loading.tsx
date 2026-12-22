export default function TenantsLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-8 w-48 rounded-lg bg-stone-200" />
      <div className="h-4 w-80 rounded bg-stone-200" />
      <div className="flex gap-2">
        <div className="h-10 w-28 rounded-full bg-stone-200" />
        <div className="h-10 w-28 rounded-full bg-stone-200" />
      </div>
      <div className="grid gap-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-28 rounded-2xl border border-stone-200 bg-white" />
        ))}
      </div>
    </div>
  );
}
