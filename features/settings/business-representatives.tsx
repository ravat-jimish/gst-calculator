"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  loadBusinessRepresentatives,
  updateBusinessRepresentative,
} from "@/features/legal/business-actions";

type Data = NonNullable<
  Awaited<ReturnType<typeof loadBusinessRepresentatives>>
>;

export function BusinessRepresentatives({
  businessId,
}: {
  businessId: string;
}) {
  const [data, setData] = useState<Data | null>();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setData(await loadBusinessRepresentatives(businessId));
  }

  useEffect(() => {
    let active = true;
    loadBusinessRepresentatives(businessId)
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setMessage("Could not load legal representatives.");
      });
    return () => {
      active = false;
    };
  }, [businessId]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await updateBusinessRepresentative(
        businessId,
        "",
        "add",
        email,
      );
      if (result) setMessage(result);
      else {
        setEmail("");
        setMessage("Representative designated.");
        await refresh();
      }
    } catch {
      setMessage("Could not update the representative. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(userId: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await updateBusinessRepresentative(
        businessId,
        userId,
        "remove",
      );
      if (result) setMessage(result);
      else {
        setMessage("Representative removed.");
        await refresh();
      }
    } catch {
      setMessage("Could not update the representative. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel settings-panel business-representatives">
      <h2>Legal representatives</h2>
      <p className="muted">
        Only the business owner can designate verified LekhaVahi accounts to
        receive notices and accept this business’s DPA.
      </p>
      {data && !data.ownerEmailVerified && (
        <p className="muted">
          Verify the owner’s email before designating representatives.
        </p>
      )}
      {message && (
        <p className="auth-feedback" role="status">
          {message}
        </p>
      )}
      {data?.representatives.map((representative) => (
        <div className="team-heading" key={representative.userId}>
          <div>
            <strong>{representative.user.name}</strong>
            <small>
              {representative.user.email}
              {!representative.user.emailVerified && " · Email not verified"}
            </small>
          </div>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void remove(representative.userId)}
          >
            Remove
          </button>
        </div>
      ))}
      {data && data.ownerEmailVerified && (
        <form className="stack" onSubmit={add}>
          <label>
            Verified LekhaVahi account email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>
          <button disabled={busy}>
            {busy ? "Saving…" : "Designate representative"}
          </button>
        </form>
      )}
    </section>
  );
}
