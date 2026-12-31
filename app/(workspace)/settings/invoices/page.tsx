import {
  WorkspaceEntry,
  workspaceScreenMetadata,
  type WorkspacePageProps,
} from "@/features/workspace/workspace-entry";
import { invoiceSettingsPath } from "@/lib/views";

export function generateMetadata({ searchParams }: WorkspacePageProps) {
  return workspaceScreenMetadata(invoiceSettingsPath, searchParams);
}

export default function Page({ searchParams }: WorkspacePageProps) {
  return (
    <WorkspaceEntry
      searchParams={searchParams}
      signedInPath={invoiceSettingsPath}
    />
  );
}
