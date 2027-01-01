import { Policy } from "../../../legal/policy";

export const dynamic = "force-dynamic";

export default async function Page({
  params,
}: {
  params: Promise<{ version: string }>;
}) {
  const { version } = await params;
  return <Policy slug="availability-ip" version={version} />;
}
