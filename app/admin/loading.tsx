import { AdminAuthFrame } from "@/features/admin/auth-frame";
import { Spinner } from "@/app/loading-indicator";

export default function Loading() {
  return (
    <AdminAuthFrame title="Opening admin">
      <p role="status" className="loading-label admin-muted">
        <Spinner /> Loading LekhaVahi Admin…
      </p>
    </AdminAuthFrame>
  );
}
