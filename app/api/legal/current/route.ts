import { publishedIndex } from "@/features/legal/publications";
import { appPath } from "@/lib/app-path";

export async function GET() {
  const versions = await publishedIndex();
  return Response.json(
    versions
      .filter((v) => v.effective)
      .map((v) => ({
        id: v.id,
        title: v.title,
        version: v.revision,
        hash: v.contentHash,
        effectiveDate: v.effectiveDate.toISOString().slice(0, 10),
        url: appPath(v.permanentPath),
      })),
    { headers: { "Cache-Control": "no-store" } },
  );
}
