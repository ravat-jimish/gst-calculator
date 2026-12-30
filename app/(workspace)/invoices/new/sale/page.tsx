import {
  WorkspaceEntry,
  workspaceScreenMetadata,
  type WorkspacePageProps,
} from "@/features/workspace/workspace-entry";

const path = "/invoices/new/sale";
export function generateMetadata({ searchParams }: WorkspacePageProps) {
  return workspaceScreenMetadata(path, searchParams);
}
export default function Page({ searchParams }: WorkspacePageProps) {
  return <WorkspaceEntry searchParams={searchParams} signedInPath={path} />;
}
