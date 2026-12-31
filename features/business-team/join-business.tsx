"use client";

import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { appPath } from "@/lib/app-path";
import {
  readWorkspaceSelection,
  writeWorkspaceSelection,
} from "@/features/workspace/workspace-selection";
import { joinBusiness } from "./join-action";

export function JoinBusiness({ id }: { id: string }) {
  const attempted = useRef(false);
  const [error, setError] = useState("");
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    if (attempted.current) return;
    attempted.current = true;
    void joinBusiness(id)
      .then((result) => {
        if ("error" in result) {
          setError(result.error ?? "Unable to join this business.");
          return;
        }
        writeWorkspaceSelection(result.userId, {
          ...readWorkspaceSelection(result.userId),
          businessId: result.businessId,
        });
        window.location.replace(appPath());
      })
      .catch(() => setError("Unable to connect. Try again."));
  }, [id]);

  async function switchAccount() {
    setSwitching(true);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error();
      window.location.replace(appPath("/join/" + id));
    } catch {
      setError("Could not sign out. Try again.");
      setSwitching(false);
    }
  }

  return (
    <>
      <h1 id="auth-heading">Join business</h1>
      {error ? (
        <>
          <p className="auth-feedback error" role="alert">
            {error}
          </p>
          <button disabled={switching} onClick={switchAccount}>
            Sign in with another email
          </button>
          <a className="home-link secondary" href={appPath()}>
            Return to LekhaVahi
          </a>
        </>
      ) : (
        <p role="status">Checking your invitation and opening the business…</p>
      )}
    </>
  );
}
