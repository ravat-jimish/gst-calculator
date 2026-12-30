"use client";

import { useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { ListSearch } from "@/app/list-controls";
import type { Team } from "./team-panel";

type Props = {
  team: Team;
  role?: Team["roles"][number];
  submit: (event: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  readOnly: boolean;
};

function moduleName(feature: Team["features"][number]) {
  if (feature.section === "Contacts") return feature.label;
  if (feature.section === "Barcode") return "Inventory";
  if (feature.section.startsWith("GST ")) return "GST Ledger";
  return feature.section;
}

export function RoleEditor({ team, role, submit, busy, readOnly }: Props) {
  const [selected, setSelected] = useState(() => new Set(role?.permissionKeys));
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const available = (key: string) =>
    team.access.permissions === null || team.access.permissions.includes(key);
  const modules = new Map<string, Team["features"]>();
  for (const feature of team.features) {
    const name = moduleName(feature);
    const list = modules.get(name) ?? [];
    list.push(feature);
    modules.set(name, list);
  }
  const chosen = [...selected].filter(available);
  const locked = selected.size - chosen.length;
  const change = (keys: string[], checked: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const key of keys) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };
  const groups = [...modules]
    .map(([name, features]) => {
      const visible = features
        .map((feature) => ({
          ...feature,
          permissions: feature.permissions.filter((permission) =>
            [
              name,
              feature.label,
              permission.label,
              permission.key,
              permission.description,
            ].some((value) => value.toLowerCase().includes(term)),
          ),
        }))
        .filter((feature) => feature.permissions.length);
      const keys = features.flatMap((feature) =>
        feature.permissions.map((permission) => permission.key),
      );
      return { name, visible, keys };
    })
    .filter((group) => group.visible.length);

  return (
    <form
      className="panel stack team-editor"
      onSubmit={readOnly ? (event) => event.preventDefault() : submit}
    >
      <input
        type="hidden"
        name="action"
        value={role ? "editRole" : "createRole"}
      />
      <input type="hidden" name="id" value={role?.id ?? ""} />
      {chosen.map((key) => (
        <input key={key} type="hidden" name="permissions" value={key} />
      ))}
      <label>
        Role name
        <input
          name="name"
          readOnly={readOnly}
          required
          maxLength={80}
          defaultValue={role?.name}
          autoComplete="off"
        />
      </label>
      <ListSearch
        label="Search permissions"
        placeholder="Search permissions"
        value={search}
        onChange={setSearch}
      />
      <div className="team-heading">
        <h3>Permissions</h3>
        <strong>{chosen.length} selected</strong>
      </div>
      {!readOnly && (
        <p className="muted">
          The business plan and your own access determine which permissions you
          can grant. Include invoice and payment viewing permissions for roles
          that need those records.
        </p>
      )}
      {locked > 0 && (
        <p className="team-message">
          {locked} saved {locked === 1 ? "permission is" : "permissions are"}{" "}
          currently unavailable. These selections will stay on this role.
        </p>
      )}
      {groups.map(({ name, visible, keys }) => {
        const shown = visible
          .flatMap((feature) =>
            feature.permissions.map((permission) => permission.key),
          )
          .filter(available);
        return (
          <details
            className="team-group"
            key={name}
            open={term ? true : undefined}
          >
            <summary>
              <strong>{name}</strong>
              <span>
                {
                  keys.filter((key) => selected.has(key) && available(key))
                    .length
                }{" "}
                / {keys.length}
              </span>
              <ChevronDown aria-hidden />
            </summary>
            <div className="team-group-content">
              {!readOnly && (
                <div className="team-buttons">
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || !shown.length}
                    onClick={() => change(shown, true)}
                  >
                    {term ? "Select matches" : "Select available"}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || !shown.length}
                    onClick={() => change(shown, false)}
                  >
                    {term ? "Clear matches" : "Clear"}
                  </button>
                </div>
              )}
              {visible.map((feature) => (
                <div key={feature.key} className="team-feature">
                  {name !== feature.label && <h3>{feature.label}</h3>}
                  {feature.permissions.map((permission) => (
                    <label key={permission.key}>
                      <input
                        type="checkbox"
                        checked={selected.has(permission.key)}
                        disabled={
                          readOnly || busy || !available(permission.key)
                        }
                        onChange={(event) =>
                          change([permission.key], event.target.checked)
                        }
                      />
                      <span>
                        {permission.label}
                        {!available(permission.key) && (
                          <small>Unavailable</small>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </details>
        );
      })}
      {!groups.length && <p className="muted">No matching permissions.</p>}
      {!readOnly && (
        <div className="team-buttons team-save">
          <a className="home-link secondary" href="#team-roles">
            Cancel
          </a>
          <button disabled={busy}>{busy ? "Saving…" : "Save role"}</button>
        </div>
      )}
    </form>
  );
}
