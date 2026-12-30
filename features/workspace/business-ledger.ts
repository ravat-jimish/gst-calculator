"use server";

import { headers } from "next/headers";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { accessFor } from "@/features/business-team/access";
import type { BusinessLedgerData } from "@/lib/ledger-data";
import { readBusinessLedger } from "./read-business-ledger";

export async function loadBusinessLedger(
  businessId: string,
): Promise<BusinessLedgerData | null> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session || typeof businessId !== "string" || !businessId) return null;

  return db.$transaction(
    async (tx) => {
      const context = await accessFor(businessId, session.user.id, tx);
      if (!context) return null;
      return readBusinessLedger(tx, context);
    },
    { isolationLevel: "RepeatableRead", timeout: 20000 },
  );
}
