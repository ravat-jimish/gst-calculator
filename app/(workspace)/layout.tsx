import { Suspense, type ReactNode } from "react";
import { WorkspaceLoader } from "@/app/workspace-loader";
import { WorkspaceLayout } from "@/features/workspace/workspace-entry";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<WorkspaceLoader splash />}>
      <WorkspaceLayout>{children}</WorkspaceLayout>
    </Suspense>
  );
}
