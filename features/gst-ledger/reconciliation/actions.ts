"use server";

import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { ownedBusiness } from "@/features/workspace/owned-business";
import { maxGstr2bBytes, normalizeGstin, parseGstr2b, validGstin, validGstr2bPeriod,
  type Gstr2bStatement, type SavedGstr2b } from "./statement";

type Result = { snapshot: SavedGstr2b | null } | { error: string };

function snapshot(row: { digest: string; fileName: string; importedAt: Date; statement: unknown }): SavedGstr2b {
  return { digest: row.digest, fileName: row.fileName, importedAt: row.importedAt.toISOString(), statement: row.statement as Gstr2bStatement };
}

async function registration(businessId: string, period: string) {
  if (typeof businessId !== "string" || !businessId || !validGstr2bPeriod(period)) return null;
  const business = await ownedBusiness(businessId);
  const gstin = normalizeGstin(business?.gstin ?? "");
  return validGstin(gstin) ? { businessId, gstin, period } : null;
}

export async function loadGstr2b(businessId: string, period: string): Promise<Result> {
  const scope = await registration(businessId, period);
  if (!scope) return { error: "Select a business with a valid GSTIN and a statement month." };
  const saved = await db.gstr2bImport.findUnique({ where: { businessId_gstin_period: scope } });
  return { snapshot: saved ? snapshot(saved) : null };
}

export async function saveGstr2b(businessId: string, period: string, expectedDigest: string | null, form: FormData): Promise<Result> {
  const scope = await registration(businessId, period);
  if (!scope) return { error: "Select a business with a valid GSTIN and a statement month." };
  const file = form instanceof FormData ? form.get("statement") : null;
  if (!(file instanceof File) || !/\.json$/i.test(file.name) || !file.size || file.size > maxGstr2bBytes) {
    return { error: "Choose a GSTR-2B JSON file up to 4 MB." };
  }
  let json: unknown;
  try {
    json = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
  } catch {
    return { error: "This file is unreadable. Download the GSTR-2B statement in JSON format and try again." };
  }
  let statement: Gstr2bStatement;
  try {
    statement = parseGstr2b(json);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "This statement could not be read." };
  }
  if (statement.gstin !== scope.gstin) return { error: "The GSTIN in the file differs from the selected business GSTIN." };
  if (statement.period !== scope.period) return { error: "The file is for " + statement.period + ". Select that statement month to import it." };

  const digest = createHash("sha256").update(JSON.stringify(statement)).digest("hex");
  const where = { businessId_gstin_period: scope };
  const existing = await db.gstr2bImport.findUnique({ where });
  const conflict = { error: "This statement changed in another session. Reload the statement before replacing it." };
  if (existing?.digest === digest) return { snapshot: snapshot(existing) };
  if ((existing?.digest ?? null) !== expectedDigest) return conflict;
  const data = { digest, fileName: file.name.slice(0, 200), statement, importedAt: new Date() };
  if (existing) {
    const updated = await db.gstr2bImport.updateMany({ where: { ...scope, digest: existing.digest }, data });
    return updated.count ? { snapshot: snapshot(data) } : conflict;
  }
  try {
    return { snapshot: snapshot(await db.gstr2bImport.create({ data: { ...scope, ...data } })) };
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "P2002")) throw error;
    const current = await db.gstr2bImport.findUnique({ where });
    return current?.digest === digest ? { snapshot: snapshot(current) } : conflict;
  }
}
