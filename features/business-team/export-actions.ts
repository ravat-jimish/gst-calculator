"use server";

import { db } from "@/lib/db";
import { getCustomerSession } from "@/lib/customer-session";
import { headers } from "next/headers";
import { accessFor, consumeMonthly, permits } from "./access";

export async function authorizeEmail(
  businessId: string,
  permission: string,
  generatorPermission?: string,
): Promise<string | null> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return "Sign in again.";
  if (
    !/^reports\.[a-z_]+\.email$/.test(permission) ||
    (generatorPermission && generatorPermission !== "reports.generator.email")
  )
    return "Invalid email request.";
  try {
    return await db.$transaction(
      async (tx) => {
        const context = await accessFor(businessId, session.user.id, tx);
        if (
          !context ||
          !permits(context.access, permission) ||
          (generatorPermission && !permits(context.access, generatorPermission))
        )
          return "Your role or plan does not allow this export.";
        if (
          !(await tx.businessPermission.findUnique({
            where: { key: permission },
            select: { key: true },
          }))
        )
          return "Invalid export request.";
        const view = permission.slice(0, permission.lastIndexOf(".")) + ".view";
        if (
          !permits(context.access, view) ||
          (view === "reports.account_ledger.view" &&
            !permits(context.access, "payments.accounts.view")) ||
          (generatorPermission &&
            (!permits(context.access, "reports.generator.view") ||
              !permits(context.access, "reports.generator.generate")))
        )
          return "Your role or plan does not allow this export.";
        if (
          !(await consumeMonthly(
            tx,
            businessId,
            context.access,
            "monthly_report_exports",
          ))
        )
          return "Your monthly export limit has been reached.";
        return null;
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "Could not authorize the export. Try again.";
  }
}
