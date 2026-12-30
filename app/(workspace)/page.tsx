import { WorkspaceEntry } from "@/features/workspace/workspace-entry";

export { generateMetadata } from "@/features/workspace/workspace-entry";

export default function Home({
  searchParams,
}: Pick<Parameters<typeof WorkspaceEntry>[0], "searchParams">) {
  return <WorkspaceEntry searchParams={searchParams} />;
}
