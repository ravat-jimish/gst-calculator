import {
  WorkspaceEntry,
  workspaceScreenMetadata,
  type WorkspacePageProps,
} from "@/features/workspace/workspace-entry";
import { invoiceDetailUrl } from "@/lib/views";

type Props = WorkspacePageProps & { params: Promise<{ invoiceId: string }> };

async function location(params: Props["params"]) {
  const id = decodeURIComponent((await params).invoiceId);
  return { id, path: invoiceDetailUrl(id, true) };
}
export async function generateMetadata({ params, searchParams }: Props) {
  return workspaceScreenMetadata((await location(params)).path, searchParams);
}
export default async function Page({ params, searchParams }: Props) {
  const { id, path } = await location(params);
  return (
    <WorkspaceEntry
      searchParams={searchParams}
      signedInPath={path}
      invoiceId={id}
    />
  );
}
