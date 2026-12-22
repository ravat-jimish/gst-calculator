"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, UsersRound, Plus, ChevronDown } from "lucide-react";
import { loadTeam, loadInvitations, respondInvitation, updateTeam } from "./actions";
import { permits } from "./permissions";

type Team = NonNullable<Awaited<ReturnType<typeof loadTeam>>>;

export function TeamPanel({ businessId }: { businessId?: string }) {
  const router = useRouter();
  const [team, setTeam] = useState<Team | null>(null);
  const [invitations, setInvitations] = useState<Awaited<ReturnType<typeof loadInvitations>>>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  async function refresh() {
    const [data, pending] = await Promise.all([businessId ? loadTeam(businessId) : null, loadInvitations()]);
    setTeam(data); setInvitations(pending); setLoading(false);
  }
  useEffect(() => { setLoading(true); setTeam(null); setEditing(null); setMessage(""); void refresh(); }, [businessId]);
  async function submit(form: FormData) {
    if (!businessId || busy) return;
    setBusy(true); setMessage("");
    try { const error = await updateTeam(businessId, form); setMessage(error ?? "Saved."); if (!error) { setEditing(null); await refresh(); router.refresh(); } }
    catch { setMessage("Could not save. Try again."); } finally { setBusy(false); }
  }
  async function respond(id: string, accept: boolean) {
    setBusy(true);
    try { const error = await respondInvitation(id, accept); setMessage(error ?? (accept ? "Business joined." : "Invitation declined.")); await refresh(); if (!error) router.refresh(); }
    catch { setMessage("Could not update invitation."); } finally { setBusy(false); }
  }
  const can = (permission: string) => permits(team?.access, permission);
  const seatCount = team ? 1 + team.members.filter(member => member.status !== "SUSPENDED").length : 0;
  const role = team?.roles.find(row => row.id === editing);
  return <div className="stack">
    <section className="panel stack settings-panel">
      <div className="section-heading"><h2><UsersRound aria-hidden size={20} /> Business team</h2></div>
      {message && <p role="status" className="gstr2b-notice">{message}</p>}
      {invitations.length > 0 && <div className="stack"><h3>Invitations to you</h3>{invitations.map(invite => <div key={invite.id} className="section-heading">
        <div><strong>{invite.business.name}</strong><p className="muted">{invite.business.gstin} · {invite.role.name}</p></div>
        <div className="builder-footer"><button type="button" className="secondary" disabled={busy} onClick={() => respond(invite.id, false)}>Decline</button><button type="button" disabled={busy} onClick={() => respond(invite.id, true)}>Accept</button></div>
      </div>)}</div>}
      {loading ? <p>Loading team…</p> : !team ? <p className="muted">Select a business to manage its team. Invitations appear here after you verify your email.</p> : <>
        <div className="section-heading"><div><strong>{team.access.plan ?? "No assigned plan"}</strong><p className="muted">{can("business.users.view") ? seatCount + " / " + (team.access.limits.employees ?? "Unlimited") + " seats including owner and invitations" : "Business membership"}</p></div></div>
        {can("business.users.view") && <div className="stack"><h3>Members</h3>
          <div className="section-heading"><div><strong>{team.owner.name}</strong><p className="muted">{team.owner.email}</p></div><span>Owner</span></div>
          {team.members.map(member => <div className="stack" key={member.id} style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
            <div className="section-heading"><div><strong>{member.user?.name ?? member.email}</strong><p className="muted">{member.user ? member.email + " · " : ""}{member.status.toLowerCase()}</p></div><span>{member.role.name}</span></div>
            <div className="builder-footer">
              {member.status === "INVITED" && can("business.users.edit") && <form action={submit} className="builder-footer"><input type="hidden" name="action" value="editMember"/><input type="hidden" name="id" value={member.id}/><input type="email" aria-label="Invitation email" name="email" defaultValue={member.email} required/><button className="secondary" disabled={busy}>Update email</button></form>}
              {can("business.roles.assign") && <form className="builder-footer" action={submit}><input type="hidden" name="action" value="assign"/><input type="hidden" name="id" value={member.id}/><select name="roleId" defaultValue={member.roleId} aria-label="Member role">
                {team.roles.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select><button className="secondary" disabled={busy}>Assign</button></form>}
              {can("business.users.suspend") && <form action={submit}><input type="hidden" name="id" value={member.id}/><input type="hidden" name="action" value={member.status === "SUSPENDED" ? "resume" : "suspend"}/><button className="secondary" disabled={busy}>{member.status === "SUSPENDED" ? "Restore" : "Suspend"}</button></form>}
              {can("business.users.remove") && <form action={submit} onSubmit={event => { if (!window.confirm("Remove this member from the business?")) event.preventDefault(); }}><input type="hidden" name="action" value="remove"/><input type="hidden" name="id" value={member.id}/><button className="secondary" disabled={busy}>Remove</button></form>}
            </div>
          </div>)}
        </div>}
        {can("business.users.invite") && can("business.roles.assign") && <form action={submit} className="stack"><h3>Invite employee</h3><p className="muted">They can accept in Settings → Business team after signing in with the verified email.</p>
          <input type="hidden" name="action" value="invite"/><label>Email<input type="email" name="email" required placeholder="employee@example.com"/></label>
          <label>Role<select name="roleId" required><option value="">Select role</option>{team.roles.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <div><button disabled={busy || !team.roles.length}>Invite member</button></div></form>}
      </>}
    </section>
    {team && can("business.roles.view") && <section className="panel stack settings-panel"><div className="section-heading"><h2><ShieldCheck size={20} aria-hidden/> Roles and permissions</h2>
      {can("business.roles.create") && <button type="button" className="secondary" onClick={() => setEditing("new")}><Plus size={16}/> New role</button>}</div>
      {!team.roles.length && <p className="muted">Create a role using the permission catalogue before inviting employees. If role creation is unavailable, ask the administrator to enable team management in your business plan.</p>}
      {team.roles.map(row => <div className="section-heading" key={row.id}><div><strong>{row.name}</strong><p className="muted">{row.permissionKeys.length} permissions</p></div><div className="builder-footer">
        {can("business.roles.edit") && <button type="button" className="secondary" onClick={() => setEditing(row.id)}>Edit</button>}
        {can("business.roles.delete") && <form action={submit} onSubmit={event => { if (!window.confirm("Delete this role?")) event.preventDefault(); }}><input type="hidden" name="action" value="deleteRole"/><input type="hidden" name="id" value={row.id}/><button className="secondary" disabled={busy}>Delete</button></form>}
      </div></div>)}
      {editing && <form key={editing} action={submit} className="stack"><h3>{role ? "Edit role" : "Create role"}</h3>
        <input type="hidden" name="action" value={role ? "editRole" : "createRole"}/><input type="hidden" name="id" value={role?.id ?? ""}/><label>Role name<input name="name" required maxLength={80} defaultValue={role?.name}/></label>
        <p className="muted">Available permissions come from the business plan and administrator overrides. Grant related invoice and payment viewing permissions when a role needs those records.</p>
        {team.features.map(feature => <details key={feature.key} className="panel"><summary>{feature.label} <ChevronDown size={14} aria-hidden/></summary><div className="builder-footer"><button type="button" className="secondary" onClick={event => event.currentTarget.closest("details")?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not(:disabled)').forEach(input => { input.checked = true; })}>Select available</button><button type="button" className="secondary" onClick={event => event.currentTarget.closest("details")?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not(:disabled)').forEach(input => { input.checked = false; })}>Clear</button></div><div className="stack">{feature.permissions.map(permission => <label key={permission.key} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" name="permissions" value={permission.key} defaultChecked={can(permission.key) && role?.permissionKeys.includes(permission.key)} disabled={!can(permission.key)} />{permission.label}{!can(permission.key) && " (Unavailable)"}
        </label>)}</div></details>)}
        <div className="builder-footer"><button disabled={busy}>Save role</button><button type="button" className="secondary" onClick={() => setEditing(null)}>Cancel</button></div>
      </form>}
    </section>}
    {team && can("business.audit.view") && <section className="panel stack settings-panel"><h2>Team activity</h2>
      {team.audit.length ? team.audit.map(row => <div className="section-heading" key={row.id}><div><strong>{row.action}</strong><p className="muted">{row.detail}</p></div><small>{new Date(row.createdAt).toLocaleString("en-IN")}</small></div>) : <p className="muted">No team changes yet.</p>}
    </section>}
  </div>;
}
