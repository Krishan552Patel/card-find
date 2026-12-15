export default function CardGridSkeleton({ count = 24 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-lg border border-border-default bg-panel p-2"
        >
          {/* Image placeholder */}
          <div className="aspect-[5/7] rounded-md bg-white/10" />
          {/* Text placeholder */}
          <div className="space-y-2 px-1 pt-3">
            <div className="h-4 w-3/4 rounded bg-white/10" />
            <div className="h-3 w-1/2 rounded bg-white/10" />
            <div className="mt-2 flex items-center justify-between">
              <div className="h-3 w-3 rounded-full bg-white/10" />
              <div className="h-4 w-12 rounded bg-white/10" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
