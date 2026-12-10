import { WorkspaceEntry, type WorkspacePageProps } from "@/features/workspace/workspace-entry";
import { privateMetadata } from "@/lib/seo";

export const metadata = { title: "Request a password reset | GST Ledger", robots: privateMetadata };

export default function Page({ searchParams }: WorkspacePageProps) {
  return <WorkspaceEntry searchParams={searchParams} emailMode="forgot" />;
}
