"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function isModifiedClick(event: MouseEvent) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

function isInternalLink(anchor: HTMLAnchorElement) {
  if (!anchor.href) return false;
  const url = new URL(anchor.href);
  return url.origin === window.location.origin && url.pathname !== window.location.pathname + "#";
}

export default function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const delayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function clearTimers() {
      if (delayRef.current) clearTimeout(delayRef.current);
      if (hideRef.current) clearTimeout(hideRef.current);
      delayRef.current = null;
      hideRef.current = null;
    }

    function start() {
      clearTimers();
      delayRef.current = setTimeout(() => setVisible(true), 160);
    }

    function onClick(event: MouseEvent) {
      if (isModifiedClick(event)) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
      if (!isInternalLink(anchor)) return;
      start();
    }

    window.addEventListener("click", onClick, true);
    window.addEventListener("popstate", start);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", start);
      clearTimers();
    };
  }, []);

  useEffect(() => {
    if (delayRef.current) clearTimeout(delayRef.current);
    delayRef.current = null;
    if (visible) {
      hideRef.current = setTimeout(() => setVisible(false), 180);
    }
  }, [pathname, searchParams, visible]);

  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50">
      <div className="h-1 w-full overflow-hidden bg-bg/60">
        <div className="h-full w-1/3 animate-[route-progress_1.1s_ease-in-out_infinite] bg-accent-teal" />
      </div>
      <div className="absolute right-4 top-4 flex items-center gap-2 rounded-lg border border-border-default bg-panel/95 px-3 py-1.5 text-xs font-medium text-gray-300 shadow-2xl backdrop-blur">
        <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/20 border-t-accent-teal" />
        Loading
      </div>
    </div>
  );
}
