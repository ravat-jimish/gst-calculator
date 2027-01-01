import { appPath } from "@/lib/app-path";
import { deliverEmail, escapeHtml } from "@/lib/auth-email";
import { db } from "@/lib/db";
import { policyVersionPath, type PolicyKey } from "@/lib/legal-releases";
import { phoneOnlyEmailSuffix } from "@/lib/phone";

export async function sendPublishedPolicyNotices(
  key: PolicyKey,
  revision: number,
) {
  const release = await db.legalRelease.findUnique({
    where: { documentKey_revision: { documentKey: key, revision } },
    select: { title: true, effectiveDate: true, requiresAcceptance: true },
  });
  if (!release?.requiresAcceptance) return;
  const origin = URL.parse(process.env.BETTER_AUTH_URL ?? "");
  if (!origin || !["http:", "https:"].includes(origin.protocol)) {
    console.error("Legal notice email unavailable: configure BETTER_AUTH_URL.");
    return;
  }
  const link = new URL(appPath(policyVersionPath(key, revision)), origin.origin)
    .href;
  const effective = release.effectiveDate.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const subject = `${release.title} · version ${revision}`;
  const send = async (to: string, business?: string) => {
    const scope = business ? ` for ${business}` : "";
    const action =
      key === "dpa"
        ? "The verified business owner or an owner-designated representative must accept this DPA for each business."
        : key === "terms"
          ? "Acceptance will be requested at sign-in from its effective date."
          : "Please review and acknowledge the policy. This is a reminder and does not restrict your business access.";
    const text = [
      `${release.title} version ${revision}${scope} is effective ${effective}.`,
      action,
      link,
    ].join("\n\n");
    const html = `<!doctype html><html lang="en"><body><p>${escapeHtml(text.split("\n\n")[0])}</p><p>${escapeHtml(action)}</p><p><a href="${escapeHtml(link)}">Review ${escapeHtml(release.title)}</a></p></body></html>`;
    return deliverEmail("noReply", { to, subject, text, html });
  };
  if (key === "dpa") {
    const businesses = await db.business.findMany({
      where: { suspendedAt: null, owner: { suspendedAt: null } },
      select: {
        name: true,
        owner: { select: { email: true, emailVerified: true } },
        representatives: {
          select: {
            user: { select: { email: true, emailVerified: true } },
          },
        },
      },
    });
    const deliveries = businesses.flatMap((business) => {
      const recipients = [
        ...(business.owner.emailVerified ? [business.owner] : []),
        ...business.representatives
          .map(({ user }) => user)
          .filter((user) => user.emailVerified),
      ];
      return [
        ...new Map(
          recipients
            .filter((user) => !user.email.endsWith(phoneOnlyEmailSuffix))
            .map((user) => [user.email.toLowerCase(), user]),
        ).values(),
      ].map((user) => send(user.email, business.name));
    });
    const results = await Promise.all(deliveries);
    if (results.some((sent) => !sent))
      console.error("Some business DPA notices could not be delivered.", {
        revision,
        failed: results.filter((sent) => !sent).length,
      });
    return;
  }
  const users = await db.user.findMany({
    where: {
      emailVerified: true,
      NOT: { email: { endsWith: phoneOnlyEmailSuffix } },
    },
    select: { email: true },
  });
  const results = await Promise.all(users.map(({ email }) => send(email)));
  if (results.some((sent) => !sent))
    console.error("Some policy notices could not be delivered.", {
      key,
      revision,
      failed: results.filter((sent) => !sent).length,
    });
}
