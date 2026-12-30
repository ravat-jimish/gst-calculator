import type { Prisma } from "@/generated/prisma/client";

export async function documentBytes(
  tx: Prisma.TransactionClient,
  businessId: string,
  excludingId?: string,
) {
  const rows = await tx.entry.findMany({
    where: { businessId, id: { not: excludingId ?? "" } },
    select: { invoiceDocument: true },
  });
  return rows.reduce((sum, { invoiceDocument: metadata }) => {
    const bytes =
      metadata && typeof metadata === "object" && !Array.isArray(metadata)
        ? metadata.bytes
        : null;
    return sum + (typeof bytes === "number" && bytes > 0 ? bytes : 0);
  }, 0);
}
