// Instant skeleton while the Riftbound card detail RSC payload loads.
export default function RiftboundCardDetailLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[320px_1fr]">
        <div>
          <div className="aspect-[5/7] w-full animate-pulse rounded-lg bg-white/10" />
        </div>
        <div className="space-y-4">
          <div className="h-8 w-2/3 animate-pulse rounded bg-white/10" />
          <div className="h-4 w-1/3 animate-pulse rounded bg-white/10" />
          <div className="space-y-2 pt-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 w-full animate-pulse rounded-lg bg-white/10" />
            ))}
          </div>
          <div className="h-64 w-full animate-pulse rounded-lg bg-white/10" />
        </div>
      </div>
    </div>
  );
}
