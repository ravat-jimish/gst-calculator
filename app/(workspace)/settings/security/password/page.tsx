import {
  WorkspaceEntry,
  workspaceScreenMetadata,
  type WorkspacePageProps,
} from "@/features/workspace/workspace-entry";

const path = "/settings/security/password";
export function generateMetadata({ searchParams }: WorkspacePageProps) {
  return workspaceScreenMetadata(path, searchParams);
}
export default function Page({ searchParams }: WorkspacePageProps) {
  return <WorkspaceEntry searchParams={searchParams} signedInPath={path} />;
}
