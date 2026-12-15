// Instant skeleton shown while the card detail RSC payload loads (cold ISR
// cache, or a card not yet rendered). Mirrors the 3-column desktop layout so
// the page doesn't visibly jump when real content streams in.
export default function CardDetailLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr_280px] gap-8">
        {/* LEFT — image + stat pills */}
        <div className="lg:sticky lg:top-20 lg:self-start">
          <div className="aspect-[5/7] w-full animate-pulse rounded-lg bg-white/10" />
          <div className="mt-4 flex flex-wrap gap-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-6 w-16 animate-pulse rounded bg-white/10" />
            ))}
          </div>
        </div>

        {/* CENTER — printings/prices + chart */}
        <div className="min-w-0 space-y-6">
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 w-full animate-pulse rounded-lg bg-white/10" />
            ))}
          </div>
          <div className="h-64 w-full animate-pulse rounded-lg bg-white/10" />
        </div>

        {/* RIGHT — metadata */}
        <div className="space-y-4">
          <div className="h-7 w-3/4 animate-pulse rounded bg-white/10" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-white/10" />
          <div className="h-9 w-full animate-pulse rounded-lg bg-white/10" />
          <div className="h-24 w-full animate-pulse rounded-lg bg-white/10" />
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-6 w-14 animate-pulse rounded bg-white/10" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
