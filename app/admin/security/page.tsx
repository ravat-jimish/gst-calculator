import { redirect } from "next/navigation";
import { getAdminSession } from "@/features/admin/access";
import { AdminAuthFrame } from "@/features/admin/auth-frame";
import { AdminAuthenticator, AdminSignOut } from "@/features/admin/auth-forms";

export default async function Page() {
  const session = await getAdminSession();
  if (!session || session.user.twoFactorEnabled)
    redirect(session?.verified ? "/admin" : "/admin/login");
  return (
    <AdminAuthFrame title="Secure your account">
      <AdminAuthenticator setup />
      <AdminSignOut />
    </AdminAuthFrame>
  );
}
