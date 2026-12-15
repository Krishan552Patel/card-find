import Link from "next/link";

export default function Pagination({
  currentPage,
  totalPages,
  baseUrl,
}: {
  currentPage: number;
  totalPages: number;
  baseUrl: string;
}) {
  if (totalPages <= 1) return null;

  const pages: (number | "...")[] = [];

  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (currentPage > 3) pages.push("...");
    for (
      let i = Math.max(2, currentPage - 1);
      i <= Math.min(totalPages - 1, currentPage + 1);
      i++
    ) {
      pages.push(i);
    }
    if (currentPage < totalPages - 2) pages.push("...");
    pages.push(totalPages);
  }

  function buildUrl(page: number) {
    const separator = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${separator}page=${page}`;
  }

  const stepLink =
    "rounded-lg border border-border-default bg-control px-3 py-1.5 text-xs font-semibold text-gray-300 transition hover:border-white/30 hover:text-white";

  return (
    <nav
      aria-label="Pagination"
      className="mt-8 flex items-center justify-center gap-2"
    >
      {currentPage > 1 && (
        <Link href={buildUrl(currentPage - 1)} className={stepLink} aria-label="Previous page">
          Prev
        </Link>
      )}

      {pages.map((page, i) =>
        page === "..." ? (
          <span key={`ellipsis-${i}`} aria-hidden="true" className="px-2 font-mono text-text-muted">
            ...
          </span>
        ) : (
          <Link
            key={page}
            href={buildUrl(page)}
            aria-label={`Page ${page}`}
            aria-current={page === currentPage ? "page" : undefined}
            className={`min-w-9 rounded-[10px] border px-3 py-1.5 font-mono text-sm transition ${
              page === currentPage
                ? "border-border-strong bg-control-hover text-white"
                : "border-border-default text-text-secondary hover:border-white/30 hover:text-white"
            }`}
          >
            {page}
          </Link>
        )
      )}

      {currentPage < totalPages && (
        <Link href={buildUrl(currentPage + 1)} className={stepLink} aria-label="Next page">
          Next
        </Link>
      )}
    </nav>
  );
}
