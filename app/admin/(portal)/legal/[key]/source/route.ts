import { getAdminSession } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { db } from "@/lib/db";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const session = await getAdminSession();
  if (
    !session?.verified ||
    !hasAdminPermission(session.user.access, "legal:read")
  )
    return new Response(null, { status: 403 });
  const { key } = await params;
  const source = await db.legalDocument.findUnique({
    where: { key },
    select: { sourcePdf: true },
  });
  if (!source) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(source.sourcePdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition":
        'attachment; filename="LekhaVahi-' + key + '-private-draft.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
