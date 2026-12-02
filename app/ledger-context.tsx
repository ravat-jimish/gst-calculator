"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { appPath } from "../lib/app-path";
import type { CachedEntry, CachedOpening, LedgerChange, LedgerSnapshot } from "../lib/ledger-data";

function openingKey(businessId: string, month: string) {
  return businessId + ":" + month;
}

function makeMaps(snapshot: LedgerSnapshot) {
  const entries = new Map<string, Map<string, CachedEntry>>();
  for (const entry of snapshot.entries) {
    let businessEntries = entries.get(entry.businessId);
    if (!businessEntries) entries.set(entry.businessId, businessEntries = new Map());
    businessEntries.set(entry.id, entry);
  }
  return {
    owner: snapshot.owner,
    businesses: new Map(snapshot.businesses.map((business) => [business.id, business])),
    entries,
    openings: new Map(snapshot.openings.map((opening) => [openingKey(opening.businessId, opening.month), opening])),
  };
}

type Maps = ReturnType<typeof makeMaps>;

function applyChange(maps: Maps, change: LedgerChange): Maps {
  switch (change.kind) {
    case "business":
      return { ...maps, businesses: new Map(maps.businesses).set(change.value.id, change.value) };
    case "entry": {
      const entry = change.value;
      const entries = new Map(maps.entries.get(entry.businessId)).set(entry.id, entry);
      return { ...maps, entries: new Map(maps.entries).set(entry.businessId, entries) };
    }
    case "opening": {
      const opening = change.value;
      return { ...maps, openings: new Map(maps.openings).set(openingKey(opening.businessId, opening.month), opening) };
    }
    case "profile":
      return { ...maps, owner: { ...maps.owner, ...change.value } };
  }
}

type LedgerStore = Maps & {
  commit: (change: LedgerChange) => void;
  navigate: (href: string) => void;
  leave: () => void;
  opening: (businessId: string, month: string) => CachedOpening | undefined;
};

const LedgerContext = createContext<LedgerStore | null>(null);

export function LedgerProvider({ snapshot, children }: { snapshot: LedgerSnapshot; children: ReactNode }) {
  const [maps, setMaps] = useState(() => makeMaps(snapshot));
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel !== "undefined") {
      const updates = new BroadcastChannel("gst-ledger-session");
      channel.current = updates;
      updates.onmessage = (event) => {
        if (event.data?.type === "signed-out" && event.data.owner === snapshot.owner.id) window.location.replace(appPath());
      };
    }
    const expiry = setTimeout(() => window.location.replace(appPath()),
      Math.min(2_147_483_647, Math.max(0, snapshot.expiresAt - Date.now() + 1000)));
    return () => {
      clearTimeout(expiry);
      channel.current?.close();
      channel.current = null;
    };
  }, [snapshot.owner.id, snapshot.expiresAt]);

  const navigate = (href: string) => {
    const path = href.replace(/^\/(?=[?#])/, "");
    const next = new URL(appPath(path), window.location.origin);
    if (next.href !== window.location.href) window.history.pushState(null, "", next);
    requestAnimationFrame(() => {
      if (next.hash) document.getElementById(next.hash.slice(1))?.scrollIntoView();
      else window.scrollTo(0, 0);
    });
  };

  return <LedgerContext.Provider value={{
    ...maps,
    commit: (change) => setMaps((current) => applyChange(current, change)),
    navigate,
    leave: () => {
      channel.current?.postMessage({ type: "signed-out", owner: snapshot.owner.id });
      window.location.replace(appPath());
    },
    opening: (businessId, month) => maps.openings.get(openingKey(businessId, month)),
  }}>{children}</LedgerContext.Provider>;
}

export function useLedger() {
  const ledger = useContext(LedgerContext);
  if (!ledger) throw new Error("Ledger context is unavailable.");
  return ledger;
}

export function LedgerLink({ href, onNavigate, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const { navigate } = useLedger();
  return <Link {...props} href={href} prefetch={false} onNavigate={(event) => {
    event.preventDefault();
    onNavigate?.(event);
    navigate(href);
  }} />;
}
