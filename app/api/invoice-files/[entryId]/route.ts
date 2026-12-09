import { auth } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { invoiceDownloadUrl } from "@/features/invoices/server/invoice-storage";

export async function GET(request: Request, { params }: { params: Promise<{ entryId: string }> }) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });
  const { entryId } = await params;
  const entry = await db.entry.findUnique({
    where: { id: entryId, business: { ownerId: session.user.id } },
    select: { invoiceDocument: true },
  });
  const metadata = entry?.invoiceDocument;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata) || typeof metadata.publicId !== "string") {
    return new Response(null, { status: 404 });
  }
  return new Response(null, { status: 302, headers: {
    Location: invoiceDownloadUrl(metadata.publicId), "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
}
