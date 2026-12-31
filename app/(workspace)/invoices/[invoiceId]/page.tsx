import { notFound } from "next/navigation";
import {
  WorkspaceEntry,
  workspaceScreenMetadata,
  type WorkspacePageProps,
} from "@/features/workspace/workspace-entry";
import { invoiceDetailUrl } from "@/lib/views";

type Props = WorkspacePageProps & { params: Promise<{ invoiceId: string }> };

export function generateMetadata({ searchParams }: Props) {
  return workspaceScreenMetadata("/invoices", searchParams);
}

export default async function Page({ searchParams, params }: Props) {
  const { invoiceId: segment } = await params;
  let invoiceId: string;
  try {
    invoiceId = decodeURIComponent(segment);
  } catch {
    notFound();
  }
  return (
    <WorkspaceEntry
      searchParams={searchParams}
      signedInPath={invoiceDetailUrl(invoiceId)}
      invoiceId={invoiceId}
    />
  );
}
