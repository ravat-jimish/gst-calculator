import type { Prisma } from "@/generated/prisma/client";

export async function documentBytes(
  tx: Prisma.TransactionClient,
  businessId: string,
  excludingId?: string,
) {
  const [result] = await tx.$queryRaw<{ total: number }[]>`
    SELECT COALESCE(
      SUM(
        CASE
          WHEN jsonb_typeof("invoiceDocument" -> 'bytes') = 'number'
            AND ("invoiceDocument" ->> 'bytes')::double precision > 0
          THEN ("invoiceDocument" ->> 'bytes')::double precision
          ELSE 0
        END
      ),
      0
    )::double precision AS total
    FROM "Entry"
    WHERE "businessId" = ${businessId}
      AND "id" <> ${excludingId ?? ""}
  `;
  return result.total;
}
