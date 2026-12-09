import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function ownedBusiness(businessId: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  return db.business.findFirst({ where: { id: businessId, ownerId: session.user.id } });
}
