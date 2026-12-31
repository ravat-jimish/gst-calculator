import { inventoryPath } from "@/lib/views";
import {
  WorkspaceEntry,
  inventoryMetadata,
} from "@/features/workspace/workspace-entry";

export const generateMetadata = inventoryMetadata;

export default function InventoryPage({
  searchParams,
}: Pick<Parameters<typeof WorkspaceEntry>[0], "searchParams">) {
  return (
    <WorkspaceEntry searchParams={searchParams} signedInPath={inventoryPath} />
  );
}
