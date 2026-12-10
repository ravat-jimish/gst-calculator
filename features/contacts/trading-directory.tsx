"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { deleteTradingParty, saveTradingParty, type DirectoryParty, type TradingPartyKind } from "./trading-party-actions";
import { useLedger } from "@/app/ledger-context";
import { LoadingLabel } from "@/app/loading-indicator";
import { useToast } from "@/app/toast";

type DirectoryDialog = { mode: "add" } | { mode: "edit" | "delete"; contact: DirectoryParty };

export function TradingDirectory({ kind }: { kind: TradingPartyKind }) {
  const label = kind === "SUPPLIER" ? "Supplier" : "Customer";
  const plural = `${label.toLowerCase()}s`;
  const { contacts: directories, commit } = useLedger();
  const contacts = directories[kind];
  const [dialog, setDialog] = useState<DirectoryDialog>();
  const [search, setSearch] = useState("");
  const toast = useToast();

  const query = search.trim().toLowerCase();
  const orderedContacts = [...contacts.values()].filter(({ name, gstin, address }) =>
    [name, gstin, address].some((value) => value.toLowerCase().includes(query)))
    .sort((a, b) => a.name.localeCompare(b.name));

  return <>
    <header className="builder-heading item-catalog-heading">
      <h1>{label}s</h1>
      {contacts.size > 0 && <input className="item-catalog-search" type="search"
        aria-label={`Search ${plural}`} placeholder="Search by name, GSTIN, or address"
        value={search} onChange={(event) => setSearch(event.target.value)} />}
      <button type="button" className="button-with-icon" onClick={() => setDialog({ mode: "add" })}>
        <Plus aria-hidden /> Add {label.toLowerCase()}
      </button>
    </header>
    {orderedContacts.length ? <>
      <div className="supplier-list-head" aria-hidden="true">
        <span>{label}</span><span>GSTIN</span><span>Address</span><span>Actions</span>
      </div>
      <ul className="invoice-records supplier-directory">
      {orderedContacts.map((contact) => <li className="panel supplier-card" key={contact.id}>
        <div className="builder-heading">
          <h2>{contact.name}</h2>
          <div className="invoice-list-actions">
            <button type="button" className="icon-button" aria-label={`Edit ${contact.name}`}
              onClick={() => setDialog({ mode: "edit", contact })}><Pencil aria-hidden /></button>
            <button type="button" className="icon-button" aria-label={`Delete ${contact.name}`}
              onClick={() => setDialog({ mode: "delete", contact })}><Trash2 aria-hidden /></button>
          </div>
        </div>
        <dl className="builder-business-details">
          <div><dt>GSTIN</dt><dd>{contact.gstin || "—"}</dd></div>
          <div><dt>Address</dt><dd className="invoice-address">{contact.address || "—"}</dd></div>
        </dl>
      </li>)}
      </ul>
    </> : <p className="panel muted" role="status">{contacts.size ? `No ${plural} match your search.` :
      `Add your first ${label.toLowerCase()}. Your ${plural} are shared across your businesses.`}</p>}
    {dialog && <DirectoryEditor kind={kind} label={label.toLowerCase()} dialog={dialog} onClose={() => setDialog(undefined)} onSave={(contact) => {
      commit({ kind: "contact", directory: kind, value: contact });
      toast(dialog.mode === "add" ? `${label} added.` : `${label} updated.`);
    }} onDelete={(contactId) => {
      commit({ kind: "delete-contact", directory: kind, id: contactId });
      toast(`${label} deleted.`);
    }} />}
  </>;
}

function DirectoryEditor({ kind, label, dialog, onClose, onSave, onDelete }: {
  kind: TradingPartyKind;
  label: string;
  dialog: DirectoryDialog;
  onClose: () => void;
  onSave: (contact: DirectoryParty) => void;
  onDelete: (contactId: string) => void;
}) {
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
        const result = await deleteTradingParty(kind, dialog.contact.id);
        if (result) return setError(result);
        onDelete(dialog.contact.id);
      } else {
        const result = await saveTradingParty(kind, contact?.id ?? null, new FormData(event.currentTarget));
        if (typeof result === "string") return setError(result);
        onSave(result);
      }
      modal.current?.close();
    } catch {
      setError(`Could not ${deleting ? "delete" : "save"} the ${label}. Try again.`);
    } finally {
      setPending(false);
    }
  }

  return <dialog ref={modal} className="workspace-dialog builder-party-dialog" aria-labelledby="directory-editor-title"
    onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <form className="stack" onSubmit={submit}>
      <h2 id="directory-editor-title">{title}</h2>
      {deleting ? <p>Delete <strong>{contact?.name}</strong> from your {label} list?</p> :
        <div className="builder-party-fields">
          <label>Name<input name="name" defaultValue={contact?.name} required maxLength={120} autoFocus /></label>
          <label>GSTIN (optional)<input name="gstin" defaultValue={contact?.gstin} maxLength={15} autoCapitalize="characters" /></label>
          <label>Address (optional)<textarea name="address" defaultValue={contact?.address} maxLength={500} rows={2} /></label>
        </div>}
      {error && <p role="alert">{error}</p>}
      <div className="builder-party-actions">
        <button type="button" className="secondary" disabled={pending} onClick={() => modal.current?.close()}>Cancel</button>
        <button type="submit" disabled={pending}>
          <LoadingLabel pending={pending} label={deleting ? "Deleting…" : "Saving…"}>{deleting ? "Delete" : "Save"}</LoadingLabel>
        </button>
      </div>
    </form>
  </dialog>;
}
