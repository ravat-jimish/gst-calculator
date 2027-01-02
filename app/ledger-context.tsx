"use client";

import Link from "next/link";
import { WorkspaceLoader } from "./workspace-loader";
import { useRouter } from "next/navigation";
import {
  readWorkspaceSelection,
  writeWorkspaceSelection,
  type WorkspaceSelection,
} from "@/features/workspace/workspace-selection";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react";
import { appPath } from "../lib/app-path";
import { loadBusinessLedger } from "@/features/workspace/business-ledger";
import type {
  BusinessLedgerData,
  CachedEntry,
  CachedOpening,
  LedgerChange,
  LedgerSnapshot,
} from "../lib/ledger-data";
import type { Receipt } from "@/features/payments/receivables";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import type { Movement } from "@/features/inventory/stock/stock-calculations";

function openingKey(businessId: string, month: string) {
  return businessId + ":" + month;
}

function makeMaps(snapshot: LedgerSnapshot) {
  return {
    owner: snapshot.owner,
    memberMasters: new Map<
      string,
      Pick<BusinessLedgerData, "memberItems" | "memberContacts">
    >(),
    invoicePreferences: snapshot.invoicePreferences,
    businesses: new Map(
      snapshot.businesses.map((business) => [business.id, business]),
    ),
    entries: new Map<string, Map<string, CachedEntry>>(),
    invoices: new Map<string, InvoiceRecord>(),
    items: new Map<string, BusinessLedgerData["memberItems"][number]>(),
    stockMovements: new Map<string, Movement>(),
    stockLevels: new Map<string, BusinessLedgerData["stockLevels"][number]>(),
    contacts: {
      CUSTOMER: new Map<string, BusinessLedgerData["memberContacts"][number]>(),
      SUPPLIER: new Map<string, BusinessLedgerData["memberContacts"][number]>(),
    },
    receipts: new Map<string, Map<string, Receipt>>(),
    paymentAccounts: new Map<string, BusinessLedgerData["paymentAccounts"]>(),
    standaloneEntries: new Map<
      string,
      BusinessLedgerData["standaloneEntries"]
    >(),
    openings: new Map<string, CachedOpening>(),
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
  return new Map(receipts).set(
    receipt.businessId,
    new Map(receipts.get(receipt.businessId)).set(receipt.id, receipt),
  );
}

function putInvoice(invoices: Maps["invoices"], invoice: InvoiceRecord) {
  const next = new Map(invoices);
  next.delete(invoice.id);
  return new Map([[invoice.id, invoice], ...next]);
}

function applyChange(maps: Maps, change: LedgerChange): Maps {
  switch (change.kind) {
    case "invoice-preferences":
      return {
        ...maps,
        invoicePreferences: {
          ...maps.invoicePreferences,
          [change.businessId]: change.value,
        },
      };
    case "business":
      return {
        ...maps,
        businesses: new Map(maps.businesses).set(change.value.id, change.value),
      };
    case "entry": {
      const entry = change.value;
      const entries = new Map(maps.entries.get(entry.businessId)).set(
        entry.id,
        entry,
      );
      return {
        ...maps,
        entries: new Map(maps.entries).set(entry.businessId, entries),
        invoices: change.invoice
          ? putInvoice(maps.invoices, change.invoice)
          : maps.invoices,
        receipts: addReceipt(maps.receipts, change.receipt),
        stockMovements: addMovements(maps.stockMovements, change.movements),
      };
    }
    case "invoice":
      return {
        ...maps,
        invoices: putInvoice(maps.invoices, change.value),
        receipts: addReceipt(maps.receipts, change.receipt),
        stockMovements: addMovements(maps.stockMovements, change.movements),
      };
    case "stock":
      return {
        ...maps,
        stockMovements: addMovements(maps.stockMovements, change.movements),
        stockLevels: change.level
          ? new Map(maps.stockLevels).set(
              `${change.level.businessId}:${change.level.itemId}`,
              change.level,
            )
          : maps.stockLevels,
      };
    case "discard-draft": {
      if (maps.invoices.get(change.id)?.status !== "draft") return maps;
      const invoices = new Map(maps.invoices);
      invoices.delete(change.id);
      return { ...maps, invoices };
    }
    case "receipt":
      return { ...maps, receipts: addReceipt(maps.receipts, change.value) };
    case "payment-accounts":
      return {
        ...maps,
        paymentAccounts: new Map(maps.paymentAccounts).set(
          change.businessId,
          change.value,
        ),
      };
    case "standalone-entry": {
      const entries = maps.standaloneEntries.get(change.businessId) ?? [];
      return {
        ...maps,
        standaloneEntries: new Map(maps.standaloneEntries).set(
          change.businessId,
          [
            ...entries.filter((row) => row.id !== change.value.id),
            change.value,
          ],
        ),
      };
    }
    case "item":
      return {
        ...maps,
        items: new Map(maps.items).set(change.value.id, change.value),
      };
    case "delete-item": {
      const items = new Map(maps.items);
      items.delete(change.id);
      return { ...maps, items };
    }
    case "contact":
      return {
        ...maps,
        contacts: {
          ...maps.contacts,
          [change.directory]: new Map(maps.contacts[change.directory]).set(
            change.value.id,
            { ...change.value, kind: change.directory },
          ),
        },
      };
    case "delete-contact": {
      const directory = new Map(maps.contacts[change.directory]);
      directory.delete(change.id);
      return {
        ...maps,
        contacts: { ...maps.contacts, [change.directory]: directory },
      };
    }
    case "opening": {
      const opening = change.value;
      return {
        ...maps,
        openings: new Map(maps.openings).set(
          openingKey(opening.businessId, opening.month),
          opening,
        ),
      };
    }
    case "profile":
      return { ...maps, owner: { ...maps.owner, ...change.value } };
  }
}

function applyBusinessData(
  maps: Maps,
  businessId: string,
  data: BusinessLedgerData,
): Maps {
  const invoices = new Map(
    [...maps.invoices].filter(
      ([, invoice]) => invoice.businessId !== businessId,
    ),
  );
  for (const invoice of data.invoices) invoices.set(invoice.id, invoice);
  const stockMovements = new Map(
    [...maps.stockMovements].filter(([, row]) => row.businessId !== businessId),
  );
  for (const row of data.stockMovements) stockMovements.set(row.id, row);
  const stockLevels = new Map(
    [...maps.stockLevels].filter(([, row]) => row.businessId !== businessId),
  );
  for (const row of data.stockLevels)
    stockLevels.set(`${row.businessId}:${row.itemId}`, row);
  const openings = new Map(
    [...maps.openings].filter(([, row]) => row.businessId !== businessId),
  );
  for (const row of data.openings)
    openings.set(openingKey(row.businessId, row.month), row);
  return {
    ...maps,
    invoices,
    stockMovements,
    stockLevels,
    openings,
    memberMasters: new Map(maps.memberMasters).set(businessId, {
      memberItems: data.memberItems,
      memberContacts: data.memberContacts,
    }),
    entries: new Map(maps.entries).set(
      businessId,
      new Map(data.entries.map((row) => [row.id, row])),
    ),
    receipts: new Map(maps.receipts).set(
      businessId,
      new Map(data.receipts.map((row) => [row.id, row])),
    ),
    paymentAccounts: new Map(maps.paymentAccounts).set(
      businessId,
      data.paymentAccounts,
    ),
    standaloneEntries: new Map(maps.standaloneEntries).set(
      businessId,
      data.standaloneEntries,
    ),
  };
}

type LoadStatus = "loading" | "ready" | "error";

type LedgerStore = Maps & {
  access: LedgerSnapshot["access"];
  suspendedBusinessCount: number;
  businessLoads: Record<string, LoadStatus>;
  ensureBusiness: (id: string) => void;
  commit: (change: LedgerChange) => void;
  workspaceSelection: WorkspaceSelection | null;
  rememberWorkspace: (selection: WorkspaceSelection) => void;
  navigate: (href: string) => void;
  leave: () => void;
  opening: (businessId: string, month: string) => CachedOpening | undefined;
};

const LedgerContext = createContext<LedgerStore | null>(null);

export function LedgerProvider({
  snapshot,
  children,
}: {
  snapshot: LedgerSnapshot;
  children: ReactNode;
}) {
  const router = useRouter();
  const [routePending, startRouteTransition] = useTransition();
  const [workspaceSelection, setWorkspaceSelection] =
    useState<WorkspaceSelection | null>(null);
  const [maps, setMaps] = useState(() => makeMaps(snapshot));
  const [businessLoads, setBusinessLoads] = useState<
    Record<string, LoadStatus>
  >({});
  const loads = useRef(
    new Map<string, { status: LoadStatus; changes: LedgerChange[] }>(),
  );
  const ensureBusiness = useCallback((id: string) => {
    const previous = loads.current.get(id);
    if (previous && previous.status !== "error") return;
    const request: { status: LoadStatus; changes: LedgerChange[] } = {
      status: "loading",
      changes: [],
    };
    loads.current.set(id, request);
    setBusinessLoads((current) => ({ ...current, [id]: "loading" }));
    void loadBusinessLedger(id)
      .then((data) => {
        if (!data) throw new Error("Business unavailable");
        request.status = "ready";
        const changes = request.changes;
        request.changes = [];
        setMaps((current) =>
          changes.reduce(applyChange, applyBusinessData(current, id, data)),
        );
        setBusinessLoads((current) => ({ ...current, [id]: "ready" }));
      })
      .catch(() => {
        request.status = "error";
        request.changes = [];
        setBusinessLoads((current) => ({ ...current, [id]: "error" }));
      });
  }, []);
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(
    () => setWorkspaceSelection(readWorkspaceSelection(snapshot.owner.id)),
    [snapshot.owner.id],
  );
  useEffect(() => {
    if (typeof BroadcastChannel !== "undefined") {
      const updates = new BroadcastChannel("gst-ledger-session");
      channel.current = updates;
      updates.onmessage = (event) => {
        if (
          event.data?.type === "signed-out" &&
          event.data.owner === snapshot.owner.id
        )
          window.location.replace(appPath());
      };
    }
    const expiry = setTimeout(
      () => window.location.replace(appPath()),
      Math.min(
        2_147_483_647,
        Math.max(0, snapshot.expiresAt - Date.now() + 1000),
      ),
    );
    return () => {
      clearTimeout(expiry);
      channel.current?.close();
      channel.current = null;
    };
  }, [snapshot.owner.id, snapshot.expiresAt]);

  const navigate = (href: string) => {
    if (routePending) return;
    const path = href.replace(/^\/(?=[?#])/, "");
    const next = new URL(appPath(path), window.location.origin);
    if (next.pathname !== window.location.pathname) {
      startRouteTransition(() =>
        router.push(href.startsWith("/") ? href : "/" + href),
      );
      return;
    }
    if (next.href !== window.location.href)
      window.history.pushState(null, "", next);
    requestAnimationFrame(() => {
      if (next.hash)
        document.getElementById(next.hash.slice(1))?.scrollIntoView();
      else window.scrollTo(0, 0);
    });
  };

  return (
    <LedgerContext.Provider
      value={{
        ...maps,
        access: snapshot.access,
        suspendedBusinessCount: snapshot.suspendedBusinessCount ?? 0,
        businessLoads,
        ensureBusiness,
        commit: (change) => {
          for (const load of loads.current.values())
            if (
              load.status === "loading" &&
              !["item", "delete-item", "contact", "delete-contact"].includes(
                change.kind,
              )
            )
              load.changes.push(change);
          setMaps((current) => {
            const id = workspaceSelection?.businessId;
            if (
              id &&
              snapshot.access[id] &&
              ["item", "delete-item", "contact", "delete-contact"].includes(
                change.kind,
              )
            ) {
              const master = current.memberMasters.get(id) ?? {
                memberItems: [],
                memberContacts: [],
              };
              const memberItems = new Map(
                (master.memberItems ?? []).map((row) => [row.id, row]),
              );
              const memberContacts = new Map(
                (master.memberContacts ?? []).map((row) => [row.id, row]),
              );
              if (change.kind === "item")
                memberItems.set(change.value.id, change.value);
              if (change.kind === "delete-item") memberItems.delete(change.id);
              if (change.kind === "contact")
                memberContacts.set(change.value.id, {
                  ...change.value,
                  kind: change.directory,
                });
              if (change.kind === "delete-contact")
                memberContacts.delete(change.id);
              return {
                ...current,
                memberMasters: new Map(current.memberMasters).set(id, {
                  memberItems: [...memberItems.values()],
                  memberContacts: [...memberContacts.values()],
                }),
              };
            }
            return applyChange(current, change);
          });
        },
        workspaceSelection,
        rememberWorkspace: (selection) => {
          setWorkspaceSelection(selection);
          writeWorkspaceSelection(snapshot.owner.id, selection);
        },
        navigate,
        leave: () => {
          channel.current?.postMessage({
            type: "signed-out",
            owner: snapshot.owner.id,
          });
          window.location.replace(appPath());
        },
        opening: (businessId, month) =>
          maps.openings.get(openingKey(businessId, month)),
      }}
    >
      <div inert={routePending} aria-busy={routePending}>
        {children}
      </div>
      {routePending && (
        <div className="workspace-navigation-pending">
          <WorkspaceLoader />
        </div>
      )}
    </LedgerContext.Provider>
  );
}

export function useLedger() {
  const ledger = useContext(LedgerContext);
  if (!ledger) throw new Error("Ledger context is unavailable.");
  const selected =
    ledger.workspaceSelection?.businessId ?? [...ledger.businesses.keys()][0];
  if (selected) {
    const masters = ledger.memberMasters.get(selected);
    return {
      ...ledger,
      items: new Map(
        (masters?.memberItems ?? []).map((item) => [item.id, item]),
      ),
      contacts: {
        CUSTOMER: new Map(
          (masters?.memberContacts ?? [])
            .filter((item) => item.kind === "CUSTOMER")
            .map((item) => [item.id, item]),
        ),
        SUPPLIER: new Map(
          (masters?.memberContacts ?? [])
            .filter((item) => item.kind === "SUPPLIER")
            .map((item) => [item.id, item]),
        ),
      },
    };
  }
  return ledger;
}

export function useBusinessLedger(businessId?: string) {
  const { businessLoads, ensureBusiness } = useLedger();
  useEffect(() => {
    if (businessId) ensureBusiness(businessId);
  }, [businessId, ensureBusiness]);
  return {
    status: businessId ? (businessLoads[businessId] ?? "loading") : "ready",
    retry: () => {
      if (businessId) ensureBusiness(businessId);
    },
  } as const;
}

export function LedgerLink({
  href,
  onNavigate,
  onPointerEnter,
  onFocus,
  prefetch = false,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const { navigate } = useLedger();
  const router = useRouter();
  const prefetchOnIntent = () => {
    if (
      !prefetch &&
      new URL(appPath(href), window.location.origin).pathname !==
        window.location.pathname
    ) {
      router.prefetch(href);
    }
  };
  return (
    <Link
      {...props}
      href={href}
      prefetch={prefetch}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        if (event.pointerType === "mouse") prefetchOnIntent();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        if (event.currentTarget.matches(":focus-visible")) prefetchOnIntent();
      }}
      onNavigate={(event) => {
        event.preventDefault();
        onNavigate?.(event);
        navigate(href);
      }}
    />
  );
}
