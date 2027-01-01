import { notFound } from "next/navigation";
import { Policy } from "../policy";

export const dynamic = "force-dynamic";

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (slug === "availability-ip") notFound();
  return <Policy slug={slug} />;
}
