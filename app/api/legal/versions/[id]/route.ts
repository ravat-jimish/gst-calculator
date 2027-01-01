import { publishedPolicy } from "@/features/legal/publications";
import { isPolicyKey } from "@/lib/legal-releases";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const match = /^([a-z-]+)-v([1-9]\d{0,8})$/.exec(id);
  if (!match || !isPolicyKey(match[1]))
    return new Response(null, { status: 404 });
  const version = await publishedPolicy(match[1], Number(match[2]));
  if (!version) return new Response(null, { status: 404 });
  return Response.json({
    id,
    title: version.title,
    version: version.revision,
    content: version.content,
    hash: version.contentHash,
    effectiveDate: version.effectiveDate.toISOString().slice(0, 10),
    publishedAt: version.publishedAt,
  });
}
