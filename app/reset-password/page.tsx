import type { Metadata } from "next";
import { privateMetadata } from "../../lib/seo";
import Link from "next/link";
import { AuthFrame } from "../auth-frame";
import { ResetPasswordForm } from "./reset-form";

export const metadata: Metadata = {
  title: "Reset password | LekhaVahi",
  description: "Set a new password for your LekhaVahi account.",
  robots: privateMetadata,
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  const validLink = typeof token === "string" && !error;
  return (
    <AuthFrame>
      <h1 id="auth-heading">
        {validLink ? "Choose a new password" : "Reset password"}
      </h1>
      {validLink ? (
        <ResetPasswordForm token={token} />
      ) : (
        <div className="auth-form">
          <p className="auth-feedback error" role="alert">
            This password link is invalid or expired.
          </p>
          <Link href="/sign-in/email/forgot" className="text-link">
            Request a new link
          </Link>
        </div>
      )}
    </AuthFrame>
  );
}
