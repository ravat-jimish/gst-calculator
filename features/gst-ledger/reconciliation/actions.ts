"use server";

import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import {
  sessionAccess,
  accessFor,
  consumeMonthly,
  permits,
} from "@/features/business-team/access";
import {
  maxGstr2bBytes,
  normalizeGstin,
  parseGstr2b,
  validGstin,
  validGstr2bPeriod,
  type Gstr2bStatement,
  type SavedGstr2b,
} from "./statement";

type Result = { snapshot: SavedGstr2b | null } | { error: string };

function snapshot(row: {
  digest: string;
  fileName: string;
  importedAt: Date;
  statement: unknown;
}): SavedGstr2b {
  return {
    digest: row.digest,
    fileName: row.fileName,
    importedAt: row.importedAt.toISOString(),
    statement: row.statement as Gstr2bStatement,
  };
}

async function registration(
  businessId: string,
  period: string,
  permission = "gst.reconciliation.view",
) {
  if (
    typeof businessId !== "string" ||
    !businessId ||
    !validGstr2bPeriod(period)
  )
    return null;
  const business = (await sessionAccess(businessId, permission))?.business;
  const gstin = normalizeGstin(business?.gstin ?? "");
  return validGstin(gstin) ? { businessId, gstin, period } : null;
}

export async function loadGstr2b(
  businessId: string,
  period: string,
): Promise<Result> {
  const scope = await registration(businessId, period);
  if (!scope)
    return {
      error: "Select a business with a valid GSTIN and a statement month.",
    };
  const saved = await db.gstr2bImport.findUnique({
    where: { businessId_gstin_period: scope },
  });
  return { snapshot: saved ? snapshot(saved) : null };
}

export async function saveGstr2b(
  businessId: string,
  period: string,
  expectedDigest: string | null,
  form: FormData,
): Promise<Result> {
  const scope = await registration(
    businessId,
    period,
    expectedDigest ? "gst.reconciliation.replace" : "gst.reconciliation.import",
  );
  if (!scope)
    return {
      error: "Select a business with a valid GSTIN and a statement month.",
    };
  const file = form instanceof FormData ? form.get("statement") : null;
  if (
    !(file instanceof File) ||
    !/\.json$/i.test(file.name) ||
    !file.size ||
    file.size > maxGstr2bBytes
  ) {
    return { error: "Choose a GSTR-2B JSON file up to 4 MB." };
  }
  let json: unknown;
  try {
    json = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
  } catch {
    return {
      error:
        "This file is unreadable. Download the GSTR-2B statement in JSON format and try again.",
    };
  }
  let statement: Gstr2bStatement;
  try {
    statement = parseGstr2b(json);
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "This statement could not be read.",
    };
  }
  if (statement.gstin !== scope.gstin)
    return {
      error: "The GSTIN in the file differs from the selected business GSTIN.",
    };
  if (statement.period !== scope.period)
    return {
      error:
        "The file is for " +
        statement.period +
        ". Select that statement month to import it.",
    };

  const digest = createHash("sha256")
    .update(JSON.stringify(statement))
    .digest("hex");
  const where = { businessId_gstin_period: scope };
  const existing = await db.gstr2bImport.findUnique({ where });
  const conflict = {
    error:
      "This statement changed in another session. Reload the statement before replacing it.",
  };
  if (existing?.digest === digest) return { snapshot: snapshot(existing) };
  if ((existing?.digest ?? null) !== expectedDigest) return conflict;
  const data = {
    digest,
    fileName: file.name.slice(0, 200),
    statement,
    importedAt: new Date(),
  };
  try {
    const context = await sessionAccess(businessId);
    if (!context) return { error: "Business unavailable." };
    return await db.$transaction(
      async (tx) => {
        const current = await tx.gstr2bImport.findUnique({ where });
        if (current?.digest === digest) return { snapshot: snapshot(current) };
        if ((current?.digest ?? null) !== expectedDigest) return conflict;
        const fresh = await accessFor(businessId, context.actorId, tx);
        if (
          !fresh ||
          !permits(
            fresh.access,
            current
              ? "gst.reconciliation.replace"
              : "gst.reconciliation.import",
          )
        )
          return { error: "Your role cannot import this statement." };
        if (
          !(await consumeMonthly(
            tx,
            businessId,
            fresh.access,
            "monthly_gstr2b_imports",
          ))
        )
          return {
            error: "Your monthly GSTR-2B import limit has been reached.",
          };
        return {
          snapshot: snapshot(
            await tx.gstr2bImport.upsert({
              where,
              create: { ...scope, ...data },
              update: data,
            }),
          ),
        };
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (!(
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["P2002", "P2034"].includes(String(error.code))
    ))
      throw error;
    const current = await db.gstr2bImport.findUnique({ where });
    return current?.digest === digest
      ? { snapshot: snapshot(current) }
      : conflict;
  }
}
