"use client";

import { permits } from "@/features/business-team/permissions";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  deleteTradingParty,
  saveTradingParty,
  type DirectoryParty,
  type TradingPartyKind,
} from "./trading-party-actions";
import { useLedger } from "@/app/ledger-context";
import { LoadingLabel } from "@/app/loading-indicator";
import { useToast } from "@/app/toast";
import {
  ListFilterPanel,
  ListFilterSummary,
  ListFilterToggle,
  ListSearch,
} from "@/app/list-controls";

type DirectoryDialog =
  { mode: "add" } | { mode: "edit" | "delete"; contact: DirectoryParty };

export function TradingDirectory({ kind }: { kind: TradingPartyKind }) {
  const label = kind === "SUPPLIER" ? "Supplier" : "Customer";
  const plural = `${label.toLowerCase()}s`;
  const {
    contacts: directories,
    commit,
    access,
    workspaceSelection,
  } = useLedger();
  const scope = workspaceSelection?.businessId
    ? access[workspaceSelection.businessId]
    : undefined;
  const can = (action: string) =>
    !scope || permits(scope, plural + "." + action);
  const contacts = directories[kind];
  const [dialog, setDialog] = useState<DirectoryDialog>();
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [registration, setRegistration] = useState("");
  const toast = useToast();

  const query = search.trim().toLowerCase();
  const orderedContacts = [...contacts.values()]
    .filter(
      ({ name, gstin, address }) =>
        (!registration ||
          (registration === "with") === Boolean(gstin.trim())) &&
        [name, gstin, address].some((value) =>
          value.toLowerCase().includes(query),
        ),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const contactActions = (contact: DirectoryParty) => (
    <div className="invoice-list-actions directory-row-actions">
      {can("edit") && (
        <button
          type="button"
          className="icon-button"
          aria-label={`Edit ${contact.name}`}
          title={`Edit ${label.toLowerCase()}`}
          onClick={() => setDialog({ mode: "edit", contact })}
        >
          <Pencil aria-hidden />
        </button>
      )}
      {can("delete") && (
        <button
          type="button"
          className="icon-button directory-delete"
          aria-label={`Delete ${contact.name}`}
          title={`Delete ${label.toLowerCase()}`}
          onClick={() => setDialog({ mode: "delete", contact })}
        >
          <Trash2 aria-hidden />
        </button>
      )}
    </div>
  );

  return (
    <>
      <header className="builder-heading invoice-index-heading">
        <h1>{label}s</h1>
        <div className="invoice-index-tools directory-tools">
          <ListSearch
            label={`Search ${plural}`}
            placeholder="Name, GSTIN, or address"
            value={search}
            onChange={setSearch}
          />
          <ListFilterToggle
            id="directory-filter-panel"
            open={filtersOpen}
            label={`${label} filters`}
            onToggle={() => setFiltersOpen(!filtersOpen)}
          />
          {can("create") && (
            <button
              type="button"
              className="button-with-icon"
              onClick={() => setDialog({ mode: "add" })}
            >
              <Plus aria-hidden /> Add {label.toLowerCase()}
            </button>
          )}
        </div>
      </header>
      <ListFilterSummary
        label={`Current ${label.toLowerCase()} filters`}
        onReset={() => {
          setSearch("");
          setRegistration("");
        }}
      >
        <span>
          {registration === "with"
            ? "With GSTIN"
            : registration === "without"
              ? "Without GSTIN"
              : `All ${plural}`}
        </span>
      </ListFilterSummary>
      <ListFilterPanel
        id="directory-filter-panel"
        open={filtersOpen}
        label={`${label} filters`}
      >
        <label>
          GSTIN
          <select
            value={registration}
            onChange={(event) => setRegistration(event.target.value)}
          >
            <option value="">{`All ${plural}`}</option>
            <option value="with">With GSTIN</option>
            <option value="without">Without GSTIN</option>
          </select>
        </label>
      </ListFilterPanel>
      {orderedContacts.length ? (
        <>
          <ul
            className="invoice-records invoice-mobile-records"
            aria-label={`${label} directory`}
          >
            {orderedContacts.map((contact) => (
              <li className="panel directory-card" key={contact.id}>
                <div className="directory-card-heading">
                  <h2>{contact.name}</h2>
                  {contactActions(contact)}
                </div>
                <dl className="directory-details">
                  <div>
                    <dt>GSTIN</dt>
                    <dd className="directory-gstin">{contact.gstin || "—"}</dd>
                  </div>
                  <div>
                    <dt>Address</dt>
                    <dd className="invoice-address">
                      {contact.address || "—"}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          <div
            className="invoice-table-scroll"
            role="region"
            aria-label={`${label} directory`}
            tabIndex={0}
          >
            <table className="invoice-table invoice-index-table directory-table">
              <thead>
                <tr>
                  <th scope="col">{label}</th>
                  <th scope="col">GSTIN</th>
                  <th scope="col">Address</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orderedContacts.map((contact) => (
                  <tr key={contact.id}>
                    <th scope="row">{contact.name}</th>
                    <td className="directory-gstin">{contact.gstin || "—"}</td>
                    <td className="invoice-address">
                      {contact.address || "—"}
                    </td>
                    <td>{contactActions(contact)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : contacts.size ? (
        <p className="panel invoice-index-state muted" role="status">
          No {plural} match your search or filters.
        </p>
      ) : (
        <p className="panel invoice-index-state muted" role="status">
          Add your first {label.toLowerCase()}. Your {plural} are shared across
          your businesses.
        </p>
      )}
      {dialog && (
        <DirectoryEditor
          kind={kind}
          label={label.toLowerCase()}
          dialog={dialog}
          onClose={() => setDialog(undefined)}
          onSave={(contact) => {
            commit({ kind: "contact", directory: kind, value: contact });
            toast(
              dialog.mode === "add" ? `${label} added.` : `${label} updated.`,
            );
          }}
          onDelete={(contactId) => {
            commit({ kind: "delete-contact", directory: kind, id: contactId });
            toast(`${label} deleted.`);
          }}
        />
      )}
    </>
  );
}

function DirectoryEditor({
  kind,
  label,
  dialog,
  onClose,
  onSave,
  onDelete,
}: {
  kind: TradingPartyKind;
  label: string;
  dialog: DirectoryDialog;
  onClose: () => void;
  onSave: (contact: DirectoryParty) => void;
  onDelete: (contactId: string) => void;
}) {
  const { workspaceSelection } = useLedger();
  const modal = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const contact = dialog.mode === "add" ? undefined : dialog.contact;
  const deleting = dialog.mode === "delete";
  const title = `${dialog.mode === "add" ? "Add" : deleting ? "Delete" : "Edit"} ${label}`;

  useEffect(() => {
    if (!modal.current?.open) modal.current?.showModal();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      if (dialog.mode === "delete") {
        const result = await deleteTradingParty(
          kind,
          dialog.contact.id,
          workspaceSelection?.businessId,
        );
        if (result) return setError(result);
        onDelete(dialog.contact.id);
      } else {
        const result = await saveTradingParty(
          kind,
          contact?.id ?? null,
          new FormData(event.currentTarget),
          workspaceSelection?.businessId,
        );
        if (typeof result === "string") return setError(result);
        onSave(result);
      }
      modal.current?.close();
    } catch {
      setError(
        `Could not ${deleting ? "delete" : "save"} the ${label}. Try again.`,
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog
      ref={modal}
      className="workspace-dialog builder-party-dialog directory-editor"
      aria-labelledby="directory-editor-title"
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <form className="stack" onSubmit={submit}>
        <h2 id="directory-editor-title">{title}</h2>
        {deleting ? (
          <p>
            Delete <strong>{contact?.name}</strong> from your {label} list?
          </p>
        ) : (
          <div className="builder-party-fields">
            <label>
              Name
              <input
                name="name"
                defaultValue={contact?.name}
                required
                maxLength={120}
                autoFocus
              />
            </label>
            <label>
              GSTIN (optional)
              <input
                name="gstin"
                defaultValue={contact?.gstin}
                maxLength={15}
                autoCapitalize="characters"
              />
            </label>
            <label>
              Address (optional)
              <textarea
                name="address"
                defaultValue={contact?.address}
                maxLength={500}
                rows={2}
              />
            </label>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="builder-party-actions">
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() => modal.current?.close()}
          >
            Cancel
          </button>
          <button type="submit" disabled={pending}>
            <LoadingLabel
              pending={pending}
              label={deleting ? "Deleting…" : "Saving…"}
            >
              {deleting ? "Delete" : "Save"}
            </LoadingLabel>
          </button>
        </div>
      </form>
    </dialog>
  );
}
