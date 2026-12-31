import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AuthFrame } from "@/app/auth-frame";
import { LoginForm } from "@/app/forms";
import { JoinBusiness } from "@/features/business-team/join-business";
import { getCustomerIdentity } from "@/lib/customer-session";
import { privateMetadata } from "@/lib/seo";

export const metadata = {
  title: "Join business | LekhaVahi",
  robots: privateMetadata,
  referrer: "no-referrer",
};

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ verified?: string; error?: string }>;
}) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) notFound();
  const query = await searchParams;
  const session = await getCustomerIdentity({ headers: await headers() });
  return (
    <AuthFrame>
      {session ? (
        <JoinBusiness key={id} id={id} />
      ) : (
        <LoginForm
          invitation
          startWithEmail
          startWithReset={false}
          phoneSandbox={false}
          signedInPath={"/join/" + id}
          verification={
            query.error
              ? "error"
              : query.verified === "1"
                ? "success"
                : undefined
          }
        />
      )}
    </AuthFrame>
  );
}
