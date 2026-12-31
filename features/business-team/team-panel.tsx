"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  History,
  Mail,
  Plus,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { useLedger } from "@/app/ledger-context";
import { ListSearch } from "@/app/list-controls";
import {
  loadTeam,
  loadInvitations,
  respondInvitation,
  updateTeam,
} from "./actions";
import { permits } from "./permissions";
import { RoleEditor } from "./role-editor";
import "./team.css";

export type Team = NonNullable<Awaited<ReturnType<typeof loadTeam>>>;
type Invitations = Awaited<ReturnType<typeof loadInvitations>>;
type Submit = (event: FormEvent<HTMLFormElement>) => void;
const sections = {
  members: {
    label: "Team members",
    action: "Manage members",
    Icon: UsersRound,
  },
  roles: {
    label: "Roles & permissions",
    action: "Manage roles",
    Icon: ShieldCheck,
  },
  invitations: {
    label: "Invitations",
    action: "Manage invitations",
    Icon: Mail,
  },
  activity: {
    label: "Activity history",
    action: "View activity",
    Icon: History,
  },
};
type Section = keyof typeof sections;
type Screen =
  Section | "overview" | "invite" | "create-role" | "edit-role" | "view-role";

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function currentScreen(): Screen {
  const key = window.location.hash.slice(6);
  if (
    window.location.hash.startsWith("#team-") &&
    (Object.hasOwn(sections, key) ||
      key === "invite" ||
      key === "create-role" ||
      key === "edit-role" ||
      key === "view-role")
  )
    return key as Screen;
  return "overview";
}

function matches(query: string, ...fields: string[]) {
  return fields.some((field) =>
    field.toLowerCase().includes(query.trim().toLowerCase()),
  );
}

function Actions({
  team,
  member,
  submit,
  busy,
}: {
  team: Team;
  member: Team["members"][number];
  submit: Submit;
  busy: boolean;
}) {
  const can = (key: string) => permits(team.access, key);
  const assign = can("business.roles.assign");
  const suspend = can("business.users.suspend");
  const remove = can("business.users.remove");
  const pending = member.status === "INVITED";
  const resend = pending && assign && can("business.users.invite");
  const edit = pending && can("business.users.edit");
  if (member.self || !(assign || suspend || remove || edit)) return null;
  return (
    <details className="team-actions">
      <summary>Manage</summary>
      <div className="team-controls">
        {resend && (
          <form onSubmit={submit}>
            <input type="hidden" name="id" value={member.id} />
            <input type="hidden" name="action" value="resendInvite" />
            <button className="secondary" disabled={busy}>
              Resend email
            </button>
          </form>
        )}
        {edit && (
          <form onSubmit={submit}>
            <input type="hidden" name="id" value={member.id} />
            <input type="hidden" name="action" value="editMember" />
            <input
              type="email"
              name="email"
              aria-label="Invitation email"
              defaultValue={member.email}
              required
              maxLength={254}
            />
            <button className="secondary" disabled={busy}>
              Update email
            </button>
          </form>
        )}
        {assign && (
          <form onSubmit={submit}>
            <input type="hidden" name="id" value={member.id} />
            <input type="hidden" name="action" value="assign" />
            <select
              name="roleId"
              defaultValue={member.roleId}
              aria-label="Member role"
            >
              {team.roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
            <button className="secondary" disabled={busy}>
              Assign role
            </button>
          </form>
        )}
        {suspend && (
          <form onSubmit={submit}>
            <input type="hidden" name="id" value={member.id} />
            <input
              type="hidden"
              name="action"
              value={member.status === "SUSPENDED" ? "resume" : "suspend"}
            />
            <button className="secondary" disabled={busy}>
              {member.status === "SUSPENDED" ? "Restore" : "Suspend"}
            </button>
          </form>
        )}
        {remove && (
          <form
            onSubmit={(event) => {
              if (
                window.confirm(
                  pending
                    ? "Cancel this invitation?"
                    : "Remove this member from the business?",
                )
              )
                submit(event);
              else event.preventDefault();
            }}
          >
            <input type="hidden" name="id" value={member.id} />
            <input type="hidden" name="action" value="remove" />
            <button className="secondary team-danger" disabled={busy}>
              {pending ? "Cancel invitation" : "Remove"}
            </button>
          </form>
        )}
      </div>
    </details>
  );
}

function MemberList({
  team,
  pending,
  query,
  submit,
  busy,
}: {
  team: Team;
  pending: boolean;
  query: string;
  submit: Submit;
  busy: boolean;
}) {
  const [status, setStatus] = useState("");
  const [role, setRole] = useState("");
  const rows = team.members.filter(
    (member) => (member.status === "INVITED") === pending,
  );
  const roles = Array.from(new Set(rows.map((row) => row.role.name))).sort();
  const visible = rows.filter(
    (member) =>
      (!status || status === member.status) &&
      (!role || role === member.role.name) &&
      matches(query, member.email, member.user?.name ?? "", member.role.name),
  );
  const owner =
    team.owner &&
    !pending &&
    (!status || status === "ACTIVE") &&
    (!role || role === "Owner") &&
    matches(query, team.owner.name, team.owner.email, "Owner")
      ? team.owner
      : null;
  return (
    <>
      {!pending && (
        <div className="team-filters">
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
          <select
            aria-label="Filter by role"
            value={role}
            onChange={(event) => setRole(event.target.value)}
          >
            <option value="">All roles</option>
            <option>Owner</option>
            {roles.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
      )}
      {!visible.length && !owner ? (
        <p className="muted">
          {pending && !rows.length && !query
            ? "No pending invitations."
            : "No matches found."}
        </p>
      ) : (
        <div className="team-table">
          <div className="team-row team-head" aria-hidden="true">
            <span>{pending ? "Email" : "Name"}</span>
            <span>Role</span>
            <span>Status</span>
            <span>Actions</span>
          </div>
          {owner && (
            <div className="team-row">
              <div>
                <strong>{owner.name}</strong>
                <small>{owner.email}</small>
              </div>
              <span>Owner</span>
              <span className="team-status">Active</span>
            </div>
          )}
          {visible.map((member) => (
            <div className="team-row" key={member.id}>
              <div>
                <strong>{member.user?.name ?? member.email}</strong>
                {member.user && <small>{member.email}</small>}
              </div>
              <span>{member.role.name}</span>
              <span className="team-status" data-status={member.status}>
                {pending
                  ? "Pending"
                  : member.status === "ACTIVE"
                    ? "Active"
                    : "Suspended"}
              </span>
              <Actions
                team={team}
                member={member}
                submit={submit}
                busy={busy}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function TeamPanel({ businessId }: { businessId?: string }) {
  const router = useRouter();
  const business = useLedger().businesses.get(businessId ?? "");
  const [team, setTeam] = useState<Team | null>(null);
  const [invitations, setInvitations] = useState<Invitations>([]);
  const [message, setMessage] = useState("");
  const [delivery, setDelivery] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [query, setQuery] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const screen = useSyncExternalStore(
    subscribe,
    currentScreen,
    () => "overview" as Screen,
  );

  async function refresh() {
    const [data, pending] = await Promise.all([
      businessId ? loadTeam(businessId) : null,
      loadInvitations(),
    ]);
    setTeam(data);
    setInvitations(pending);
    setFailed(false);
  }
  useEffect(() => {
    void refresh()
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [businessId]);
  useEffect(() => {
    setQuery("");
    setMessage("");
    if (screen !== "invitations") setDelivery("");
    if (!loading) heading.current?.focus();
  }, [screen]);

  async function run(
    action: () => Promise<string | null | { notification: string }>,
    destination?: Section | "overview",
    refreshWorkspace = false,
  ) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setDelivery("");
    try {
      const result = await action();
      if (typeof result === "string") {
        setMessage(result);
        return;
      }
      await refresh();
      if (refreshWorkspace) router.refresh();
      if (result) setDelivery(result.notification);
      if (destination) window.location.hash = "team-" + destination;
      else if (!result) setMessage("Saved.");
    } catch {
      setMessage("Could not update the team. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const submit: Submit = (event) => {
    event.preventDefault();
    if (!businessId) return;
    const form = new FormData(event.currentTarget);
    const action = form.get("action");
    const destination =
      action === "invite"
        ? "invitations"
        : action === "createRole" || action === "editRole"
          ? "roles"
          : undefined;
    const editingOwnRole = action === "editRole" && !team?.access.owner;
    void run(() => updateTeam(businessId, form), destination, editingOwnRole);
  };
  const can = (key: string) => permits(team?.access, key);
  const users = can("business.users.view");
  const roles = can("business.roles.view");
  const invite = can("business.users.invite") && can("business.roles.assign");
  const seats = team
    ? 1 + team.members.filter((member) => member.status !== "SUSPENDED").length
    : 0;
  const limit = team?.access.limits.employees;
  const pending =
    team?.members.filter((member) => member.status === "INVITED").length ?? 0;
  const role = team?.roles.find((row) => row.id === editing);
  const available = {
    members: users,
    roles,
    invitations: users || invite || invitations.length > 0,
    activity: can("business.audit.view"),
  };
  const allowed =
    screen === "overview" ||
    (screen === "invite"
      ? invite
      : screen === "create-role"
        ? roles && can("business.roles.create")
        : screen === "view-role"
          ? roles && !!role
          : screen === "edit-role"
            ? roles && !!role && can("business.roles.edit")
            : available[screen]);
  const title =
    screen === "overview"
      ? "Business team"
      : screen === "invite"
        ? "Invite member"
        : screen === "create-role"
          ? "Create role"
          : screen === "edit-role"
            ? "Edit role"
            : screen === "view-role"
              ? "Role permissions"
              : sections[screen].label;
  const parent =
    screen === "invite"
      ? "invitations"
      : screen === "create-role" ||
          screen === "edit-role" ||
          screen === "view-role"
        ? "roles"
        : "overview";
  const showInvite =
    invite && (screen === "members" || screen === "invitations");
  const showSearch =
    screen === "members" ||
    screen === "roles" ||
    screen === "activity" ||
    screen === "invitations";

  return (
    <div className="business-team stack" aria-busy={busy}>
      {screen !== "overview" && (
        <a className="team-back" href={"#team-" + parent}>
          <ArrowLeft aria-hidden />{" "}
          {parent === "overview" ? "Business team" : sections[parent].label}
        </a>
      )}
      <header className="team-heading">
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {title}
          </h2>
          {business && <p className="muted">{business.name}</p>}
        </div>
        {!loading && allowed && showInvite && (
          <a className="team-primary" href="#team-invite">
            <Plus aria-hidden /> Invite member
          </a>
        )}
        {screen === "roles" && roles && can("business.roles.create") && (
          <a className="team-primary" href="#team-create-role">
            <Plus aria-hidden /> Create role
          </a>
        )}
      </header>
      {(message || delivery) && (
        <p className="team-message" role="status">
          {message || delivery}
        </p>
      )}
      {loading ? (
        <p role="status">Loading team…</p>
      ) : failed ? (
        <div className="panel stack">
          <p>Could not load the team.</p>
          <button onClick={() => void refresh().catch(() => setFailed(true))}>
            Retry
          </button>
        </div>
      ) : !allowed ? (
        <p className="panel">
          This screen is unavailable. Return to Business team to see your
          available options.
        </p>
      ) : screen === "overview" ? (
        <>
          {team && (
            <div className="team-summary">
              <div>
                <small>Current plan</small>
                <strong>{team.access.plan ?? "No assigned plan"}</strong>
              </div>
              {users && (
                <>
                  <div>
                    <small>Seats used</small>
                    <strong>
                      {seats} / {limit ?? "Unlimited"}
                    </strong>
                    {limit != null && (
                      <progress
                        aria-label="Seats used"
                        value={seats}
                        max={Math.max(1, limit)}
                      />
                    )}
                  </div>
                  <div>
                    <small>Pending invites</small>
                    <strong>{pending}</strong>
                  </div>
                </>
              )}
            </div>
          )}
          {users && (
            <small className="muted">
              Seats include the owner, active members and pending invitations.
            </small>
          )}
          <nav className="team-nav" aria-label="Business team sections">
            {(Object.keys(sections) as Section[])
              .filter((key) => available[key])
              .map((key) => {
                const { label, action, Icon } = sections[key];
                return (
                  <a key={key} href={"#team-" + key}>
                    <span className="team-icon">
                      <Icon aria-hidden />
                    </span>
                    <strong>{label}</strong>
                    <span className="team-link-label">
                      {key === "invitations" && invitations.length
                        ? invitations.length + " awaiting your response"
                        : action}
                    </span>
                    <ArrowRight aria-hidden />
                  </a>
                );
              })}
          </nav>
          {!Object.values(available).some(Boolean) && (
            <p className="panel muted">
              {team
                ? "Your role has no team management permissions."
                : "Verified email invitations will appear here. Select a business to manage its team."}
            </p>
          )}
        </>
      ) : (
        <>
          {showSearch && (
            <ListSearch
              label={"Search " + title.toLowerCase()}
              placeholder={"Search " + title.toLowerCase()}
              value={query}
              onChange={setQuery}
            />
          )}
          {screen === "invitations" && (
            <>
              {invitations.length > 0 && (
                <section className="panel stack">
                  <h3>Invitations to you</h3>
                  {invitations
                    .filter((row) =>
                      matches(
                        query,
                        row.business.name,
                        row.business.gstin,
                        row.role.name,
                      ),
                    )
                    .map((row) => (
                      <div className="team-heading" key={row.id}>
                        <div>
                          <strong>{row.business.name}</strong>
                          <small>
                            {row.business.gstin} · {row.role.name}
                          </small>
                        </div>
                        <div className="team-buttons">
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() =>
                              void run(
                                () => respondInvitation(row.id, false),
                                !users && !invite && invitations.length === 1
                                  ? "overview"
                                  : undefined,
                              )
                            }
                          >
                            Decline
                          </button>
                          <button
                            disabled={busy}
                            onClick={() =>
                              void run(
                                () => respondInvitation(row.id, true),
                                undefined,
                                true,
                              )
                            }
                          >
                            Accept
                          </button>
                        </div>
                      </div>
                    ))}
                </section>
              )}
              {team && users && (
                <section className="panel stack">
                  <h3>Sent invitations</h3>
                  <MemberList
                    team={team}
                    pending
                    query={query}
                    submit={submit}
                    busy={busy}
                  />
                </section>
              )}
              {!users && !invitations.length && (
                <p className="panel muted">No pending invitations.</p>
              )}
            </>
          )}
          {team && screen === "members" && (
            <section className="panel stack">
              <MemberList
                team={team}
                pending={false}
                query={query}
                submit={submit}
                busy={busy}
              />
            </section>
          )}
          {team && screen === "invite" && (
            <form className="panel stack" onSubmit={submit}>
              <input type="hidden" name="action" value="invite" />
              <p className="muted">
                We’ll email a Join business link. The member joins automatically
                when they sign in through the link with this verified email.
              </p>
              <label>
                Email
                <input
                  type="email"
                  name="email"
                  required
                  maxLength={254}
                  placeholder="employee@example.com"
                />
              </label>
              <label>
                Role
                <select name="roleId" required>
                  <option value="">Select role</option>
                  {team.roles.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
              {!team.roles.length && (
                <p>
                  Create a role before inviting employees.{" "}
                  {roles && <a href="#team-roles">Manage roles</a>}
                </p>
              )}
              {users && limit != null && seats >= limit && (
                <p className="team-message">
                  All {limit} seats are in use. Free a seat to invite another
                  member.
                </p>
              )}
              <div className="team-buttons">
                <a className="home-link secondary" href="#team-invitations">
                  Cancel
                </a>
                <button
                  disabled={
                    busy ||
                    !team.roles.length ||
                    (users && limit != null && seats >= limit)
                  }
                >
                  Invite member
                </button>
              </div>
            </form>
          )}
          {team && screen === "roles" && (
            <section className="panel stack">
              {!team.roles.length ? (
                <p className="muted">
                  No roles yet.{" "}
                  {can("business.roles.create")
                    ? "Create a role before inviting employees."
                    : "Ask your administrator to enable role creation."}
                </p>
              ) : (
                <div className="team-table">
                  <div className="team-row team-head" aria-hidden="true">
                    <span>Role</span>
                    <span>Members</span>
                    <span>Permissions</span>
                    <span>Actions</span>
                  </div>
                  {team.roles
                    .filter((row) => matches(query, row.name))
                    .map((row) => {
                      const assigned = team.members.filter(
                        (member) => member.roleId === row.id,
                      );
                      const manageable =
                        team.access.owner || row.permissionKeys.every(can);
                      const active = row.permissionKeys.filter(
                        (key) =>
                          team.access.permissions === null ||
                          team.access.permissions.includes(key),
                      ).length;
                      return (
                        <div className="team-row" key={row.id}>
                          <strong>{row.name}</strong>
                          <span>
                            {users
                              ? assigned.filter(
                                  (member) => member.status !== "INVITED",
                                ).length
                              : "—"}
                            <small>Members</small>
                          </span>
                          <span>
                            {active === row.permissionKeys.length
                              ? active
                              : active + " / " + row.permissionKeys.length}
                            <small>
                              {active === row.permissionKeys.length
                                ? "Permissions"
                                : "Active / saved"}
                            </small>
                          </span>
                          <div className="team-buttons">
                            {manageable && can("business.roles.edit") ? (
                              <a
                                className="home-link secondary"
                                href="#team-edit-role"
                                onClick={() => setEditing(row.id)}
                              >
                                Edit
                              </a>
                            ) : (
                              <a
                                className="home-link secondary"
                                href="#team-view-role"
                                onClick={() => setEditing(row.id)}
                              >
                                View
                              </a>
                            )}
                            {manageable && can("business.roles.delete") && (
                              <form
                                onSubmit={(event) => {
                                  if (window.confirm("Delete this role?"))
                                    submit(event);
                                  else event.preventDefault();
                                }}
                              >
                                <input
                                  type="hidden"
                                  name="action"
                                  value="deleteRole"
                                />
                                <input type="hidden" name="id" value={row.id} />
                                <button
                                  className="secondary team-danger"
                                  disabled={busy || assigned.length > 0}
                                  title={
                                    assigned.length
                                      ? "Reassign members and invitations first"
                                      : undefined
                                  }
                                >
                                  Delete
                                </button>
                              </form>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  {!team.roles.some((row) => matches(query, row.name)) && (
                    <p className="muted">No matching roles.</p>
                  )}
                </div>
              )}
            </section>
          )}
          {team &&
            (screen === "create-role" ||
              screen === "edit-role" ||
              screen === "view-role") && (
              <RoleEditor
                key={screen === "create-role" ? "new" : role?.id}
                team={team}
                role={screen === "create-role" ? undefined : role}
                readOnly={screen === "view-role"}
                busy={busy}
                submit={submit}
              />
            )}
          {team && screen === "activity" && (
            <section className="panel stack">
              {team.audit
                .filter((row) => matches(query, row.action, row.detail))
                .map((row) => (
                  <div className="team-heading team-event" key={row.id}>
                    <div>
                      <strong>
                        {row.action
                          .replace(/([a-z])([A-Z])/g, "$1 $2")
                          .replace(/^./, (c) => c.toUpperCase())}
                      </strong>
                      <small>{row.detail}</small>
                    </div>
                    <time dateTime={new Date(row.createdAt).toISOString()}>
                      {new Date(row.createdAt).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </div>
                ))}
              {!team.audit.some((row) =>
                matches(query, row.action, row.detail),
              ) && (
                <p className="muted">
                  {query ? "No matching activity." : "No team changes yet."}
                </p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
