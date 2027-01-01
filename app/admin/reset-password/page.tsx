import { AdminLink as Link } from "@/features/admin/admin-link";
import { AdminAuthFrame } from "@/features/admin/auth-frame";
import { AdminPasswordForm } from "@/features/admin/password-forms";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return (
    <AdminAuthFrame title="Choose a new password">
      {typeof token === "string" && !error ? (
        <AdminPasswordForm token={token} />
      ) : (
        <>
          <p>This reset link is invalid or expired.</p>
          <Link href="/admin/forgot-password">Request a new link</Link>
        </>
      )}
    </AdminAuthFrame>
  );
}
