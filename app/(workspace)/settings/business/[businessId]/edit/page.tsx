import {
  WorkspaceEntry,
  workspaceScreenMetadata,
  type WorkspacePageProps,
} from "@/features/workspace/workspace-entry";

type Props = WorkspacePageProps & { params: Promise<{ businessId: string }> };

async function location(params: Props["params"]) {
  const id = decodeURIComponent((await params).businessId);
  return { id, path: "/settings/business/" + encodeURIComponent(id) + "/edit" };
}
export async function generateMetadata({ params, searchParams }: Props) {
  return workspaceScreenMetadata((await location(params)).path, searchParams);
}
export default async function Page({ params, searchParams }: Props) {
  const { path } = await location(params);
  return <WorkspaceEntry searchParams={searchParams} signedInPath={path} />;
}
