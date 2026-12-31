import { headers } from "next/headers";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";

export async function ownedBusiness(businessId: string) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return null;
  return db.business.findFirst({
    where: { id: businessId, ownerId: session.user.id, suspendedAt: null },
  });
}
