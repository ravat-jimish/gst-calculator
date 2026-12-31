import { AdminAuthFrame } from "@/features/admin/auth-frame";
import { AdminPasswordForm } from "@/features/admin/password-forms";

export default function Page() {
  return (
    <AdminAuthFrame title="Reset admin password">
      <AdminPasswordForm />
    </AdminAuthFrame>
  );
}
