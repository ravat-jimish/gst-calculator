import { BrandMark } from "./brand-mark";

export function WorkspaceLoader({ splash = false }: { splash?: boolean }) {
  return (
    <div
      className={
        splash ? "workspace-loader workspace-loader-splash" : "workspace-loader"
      }
      role="status"
    >
      <BrandMark />
      {splash && <strong>LekhaVahi</strong>}
      <span>Loading workspace…</span>
    </div>
  );
}
