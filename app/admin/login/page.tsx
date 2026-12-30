import { redirect } from "next/navigation";
import { adminAuthConfigured } from "@/features/admin/auth";
import { getAdminSession } from "@/features/admin/access";
import { AdminAuthFrame } from "@/features/admin/auth-frame";
import { AdminLogin } from "@/features/admin/auth-forms";

export default async function Page() {
  const session = await getAdminSession();
  if (session?.verified) redirect("/admin");
  return (
    <AdminAuthFrame title="Administrator sign in">
      <AdminLogin configured={adminAuthConfigured()} />
    </AdminAuthFrame>
  );
}
