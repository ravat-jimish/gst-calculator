import {
  WorkspaceEntry,
  type WorkspacePageProps,
} from "@/features/workspace/workspace-entry";
import { privateMetadata } from "@/lib/seo";

export const metadata = {
  title: "Sign in | LekhaVahi",
  robots: privateMetadata,
};

export default function Page({ searchParams }: WorkspacePageProps) {
  return <WorkspaceEntry searchParams={searchParams} emailMode="signin" />;
}
