import type { Metadata } from "next";
import { privateMetadata } from "../../lib/seo";
import Link from "next/link";
import { Brand } from "../shell";
import { ResetPasswordForm } from "./reset-form";

export const metadata: Metadata = {
  title: "Reset password | GST Ledger",
  description: "Set a new password for your GST Ledger account.",
  robots: privateMetadata,
};

export default async function ResetPasswordPage({ searchParams }: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return <main className="login">
    <div className="login-brand"><Brand /></div>
    <section className="panel">
      <h1>Choose a password</h1>
      {typeof token === "string" && !error ? <ResetPasswordForm token={token} /> : <>
        <p className="muted">This password link is invalid or expired.</p>
        <Link href="/?auth=email&forgot=1" className="text-link">Request a new link</Link>
      </>}
    </section>
  </main>;
}
