"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { readWorkspaceSelection, writeWorkspaceSelection, type WorkspaceSelection } from "@/features/workspace/workspace-selection";
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { appPath } from "../lib/app-path";
import type { CachedEntry, CachedOpening, LedgerChange, LedgerSnapshot } from "../lib/ledger-data";
import type { Receipt } from "@/features/payments/receivables";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import type { Movement } from "@/features/inventory/stock/stock-calculations";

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
  const receipts = new Map<string, Map<string, Receipt>>();
  for (const receipt of snapshot.receipts) {
    let businessReceipts = receipts.get(receipt.businessId);
    if (!businessReceipts) receipts.set(receipt.businessId, businessReceipts = new Map());
    businessReceipts.set(receipt.id, receipt);
  }
  return {
    owner: snapshot.owner,
    invoicePreferences: snapshot.invoicePreferences,
    businesses: new Map(snapshot.businesses.map((business) => [business.id, business])),
    entries,
    invoices: new Map(snapshot.invoices.map((invoice) => [invoice.id, invoice])),
    items: new Map(snapshot.items.map((item) => [item.id, item])),
    stockMovements: new Map(snapshot.stockMovements.map((row) => [row.id, row])),
    stockLevels: new Map(snapshot.stockLevels.map((row) => [`${row.businessId}:${row.itemId}`, row])),
    contacts: {
      CUSTOMER: new Map(snapshot.contacts.filter(({ kind }) => kind === "CUSTOMER").map((contact) => [contact.id, contact])),
      SUPPLIER: new Map(snapshot.contacts.filter(({ kind }) => kind === "SUPPLIER").map((contact) => [contact.id, contact])),
    },
    receipts,
    openings: new Map(snapshot.openings.map((opening) => [openingKey(opening.businessId, opening.month), opening])),
  };
}

type Maps = ReturnType<typeof makeMaps>;

function addMovements(current: Maps["stockMovements"], movements?: Movement[]) {
  if (!movements?.length) return current;
  const next = new Map(current);
  for (const row of movements) next.set(row.id, row);
  return next;
}

function addReceipt(receipts: Maps["receipts"], receipt?: Receipt) {
  if (!receipt) return receipts;
  return new Map(receipts).set(receipt.businessId, new Map(receipts.get(receipt.businessId)).set(receipt.id, receipt));
}

function putInvoice(invoices: Maps["invoices"], invoice: InvoiceRecord) {
  const next = new Map(invoices);
  next.delete(invoice.id);
  return new Map([[invoice.id, invoice], ...next]);
}

function applyChange(maps: Maps, change: LedgerChange): Maps {
  switch (change.kind) {
    case "invoice-preferences":
      return { ...maps, invoicePreferences: { ...maps.invoicePreferences, [change.businessId]: change.value } };
    case "business":
      return { ...maps, businesses: new Map(maps.businesses).set(change.value.id, change.value) };
    case "entry": {
      const entry = change.value;
      const entries = new Map(maps.entries.get(entry.businessId)).set(entry.id, entry);
      return { ...maps, entries: new Map(maps.entries).set(entry.businessId, entries),
        invoices: change.invoice ? putInvoice(maps.invoices, change.invoice) : maps.invoices,
        receipts: addReceipt(maps.receipts, change.receipt), stockMovements: addMovements(maps.stockMovements, change.movements) };
    }
    case "invoice":
      return { ...maps, invoices: putInvoice(maps.invoices, change.value), receipts: addReceipt(maps.receipts, change.receipt),
        stockMovements: addMovements(maps.stockMovements, change.movements) };
    case "stock":
      return { ...maps, stockMovements: addMovements(maps.stockMovements, change.movements),
        stockLevels: change.level ? new Map(maps.stockLevels).set(`${change.level.businessId}:${change.level.itemId}`, change.level) : maps.stockLevels };
    case "discard-draft": {
      if (maps.invoices.get(change.id)?.status !== "draft") return maps;
      const invoices = new Map(maps.invoices);
      invoices.delete(change.id);
      return { ...maps, invoices };
    }
    case "receipt":
      return { ...maps, receipts: addReceipt(maps.receipts, change.value) };
    case "item":
      return { ...maps, items: new Map(maps.items).set(change.value.id, change.value) };
    case "delete-item": {
      const items = new Map(maps.items);
      items.delete(change.id);
      return { ...maps, items };
    }
    case "contact":
      return { ...maps, contacts: { ...maps.contacts, [change.directory]: new Map(maps.contacts[change.directory]).set(change.value.id, { ...change.value, kind: change.directory }) } };
    case "delete-contact": {
      const directory = new Map(maps.contacts[change.directory]);
      directory.delete(change.id);
      return { ...maps, contacts: { ...maps.contacts, [change.directory]: directory } };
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
  workspaceSelection: WorkspaceSelection | null;
  rememberWorkspace: (selection: WorkspaceSelection) => void;
  navigate: (href: string) => void;
  leave: () => void;
  opening: (businessId: string, month: string) => CachedOpening | undefined;
};

const LedgerContext = createContext<LedgerStore | null>(null);

export function LedgerProvider({ snapshot, children }: { snapshot: LedgerSnapshot; children: ReactNode }) {
  const router = useRouter();
  const [workspaceSelection, setWorkspaceSelection] = useState<WorkspaceSelection | null>(null);
  const [maps, setMaps] = useState(() => makeMaps(snapshot));
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => setWorkspaceSelection(readWorkspaceSelection(snapshot.owner.id)), [snapshot.owner.id]);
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
    if (next.pathname !== window.location.pathname) {
      router.push(href.startsWith("/") ? href : "/" + href);
      return;
    }
    if (next.href !== window.location.href) window.history.pushState(null, "", next);
    requestAnimationFrame(() => {
      if (next.hash) document.getElementById(next.hash.slice(1))?.scrollIntoView();
      else window.scrollTo(0, 0);
    });
  };

  return <LedgerContext.Provider value={{
    ...maps,
    commit: (change) => setMaps((current) => applyChange(current, change)),
    workspaceSelection,
    rememberWorkspace: (selection) => {
      setWorkspaceSelection(selection);
      writeWorkspaceSelection(snapshot.owner.id, selection);
    },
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
