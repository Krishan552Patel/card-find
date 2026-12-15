export default function AccountDecksLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 h-8 w-40 animate-pulse rounded bg-white/10" />
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <div className="h-12 animate-pulse rounded-lg bg-white/10" />
          <div className="h-72 animate-pulse rounded-lg bg-panel border border-border-default" />
        </div>
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-20 animate-pulse rounded-lg bg-panel border border-border-default" />
          ))}
        </div>
      </div>
    </div>
  );
}
