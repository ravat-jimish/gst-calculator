"use client";

import { LoadingLabel } from "./loading-indicator";

import { Pencil } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useLedger } from "./ledger-context";
import { updateProfile } from "./actions";

type Profile = {
  name: string;
  email: string;
  contactPhone: string | null;
  jobTitle: string | null;
};

export function ProfilePanel({ profile }: { profile: Profile }) {
  const { commit } = useLedger();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const result = await updateProfile(fields);
      if (typeof result === "string") setError(result);
      else {
        commit(result.change);
        setEditing(false);
        setSaved(true);
      }
    } catch {
      setError("Could not save your profile. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <section className="panel">
    <div className="section-heading">
      <h2>Profile</h2>
      {!editing && <button type="button" className="icon-button profile-button" aria-label="Edit profile"
        title="Edit profile" onClick={() => {
          setSaved(false);
          setEditing(true);
        }}><Pencil aria-hidden /></button>}
    </div>
    {saved && <p className="success" role="status">Profile updated.</p>}
    {editing ? <form method="post" className="stack" onSubmit={save}>
      <label>Name<input name="name" defaultValue={profile.name} autoComplete="name" maxLength={100} required /></label>
      <label>Email<input type="email" value={profile.email} placeholder="Not added" disabled /></label>
      <label><span>Phone number <span className="muted optional">(optional)</span></span>
        <input name="contactPhone" type="tel" defaultValue={profile.contactPhone ?? ""} autoComplete="tel" maxLength={32} />
      </label>
      <label><span>Job title <span className="muted optional">(optional)</span></span>
        <input name="jobTitle" defaultValue={profile.jobTitle ?? ""} autoComplete="organization-title" maxLength={100} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="profile-actions">
        <button type="submit" disabled={!!pending}><LoadingLabel pending={pending} label="Saving profile…">Save profile</LoadingLabel></button>
        <button type="button" className="secondary" disabled={!!pending} onClick={() => {
          setError("");
          setEditing(false);
        }}>Cancel</button>
      </div>
    </form> : <dl className="profile-details">
      <div><dt>Name</dt><dd>{profile.name}</dd></div>
      <div><dt>Email</dt><dd>{profile.email || "Not added"}</dd></div>
      <div><dt>Phone number</dt><dd>{profile.contactPhone || "Not added"}</dd></div>
      <div><dt>Job title</dt><dd>{profile.jobTitle || "Not added"}</dd></div>
    </dl>}
  </section>;
}
