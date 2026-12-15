"use client";

import { useEffect } from "react";

// Every "Buy" link in the price tables (and the deck page) is a plain anchor
// to an external store domain, so one document-level listener covers them all
// instead of instrumenting five components. sendBeacon survives the tab
// navigating away to the store.
// ponytail: middle-click/ctrl-click opens fire "click" too, but the browser
// "auxclick" path (pure middle-button) is not tracked — add an auxclick
// listener if that gap ever matters.
export default function BuyClickTracker() {
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement)) return;
      let url: URL;
      try {
        url = new URL(a.href);
      } catch {
        return;
      }
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      if (url.origin === location.origin) return;
      // Footer attribution links, not stores.
      if (/(^|\.)github\.com$|riftcodex\.com$/.test(url.hostname)) return;
      const payload = JSON.stringify({
        href: a.href.slice(0, 1000),
        page: (location.pathname + location.search).slice(0, 500),
      });
      navigator.sendBeacon?.("/api/track/buy", new Blob([payload], { type: "application/json" }));
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
