import { AdminLink as Link } from "@/features/admin/admin-link";
import { AdminAuthFrame } from "@/features/admin/auth-frame";
import { AdminAuthenticator } from "@/features/admin/auth-forms";

export default function Page() {
  return (
    <AdminAuthFrame title="Two-step verification">
      <AdminAuthenticator />
      <Link href="/admin/login">Back to sign in</Link>
    </AdminAuthFrame>
  );
}
