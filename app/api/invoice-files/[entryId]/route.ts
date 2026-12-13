import { auth } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { invoiceDownloadUrl } from "@/features/invoices/server/invoice-storage";
import { invoiceDocumentName } from "@/lib/document-name";

export async function GET(request: Request, { params }: { params: Promise<{ entryId: string }> }) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });
  const { entryId } = await params;
  const entry = await db.entry.findUnique({
    where: { id: entryId, business: { ownerId: session.user.id } },
    select: { invoiceDocument: true, type: true, invoice: true, date: true, business: { select: { name: true } } },
  });
  const metadata = entry?.invoiceDocument;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata) || typeof metadata.publicId !== "string") {
    return new Response(null, { status: 404 });
  }
  const filename = invoiceDocumentName(entry.business.name, entry.type, entry.invoice, entry.date.toISOString().slice(0, 10)) + ".pdf";
  const asciiFilename = filename.replace(/[^\x20-\x7E]/g, "");
  try {
    const file = await fetch(invoiceDownloadUrl(metadata.publicId), { cache: "no-store", signal: request.signal });
    if (!file.ok || !file.body) return new Response(null, { status: file.status === 404 ? 404 : 502 });
    return new Response(file.body, { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    } });
  } catch {
    return new Response(null, { status: 502 });
  }
}
