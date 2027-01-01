import { appPath } from "@/lib/app-path";
import { deliverEmail, escapeHtml } from "@/lib/auth-email";
import { palette } from "@/lib/palette";

export async function sendInvitationEmail(
  id: string,
  to: string,
  business: string,
  role: string,
  expiresAt: Date,
) {
  const origin = URL.parse(process.env.BETTER_AUTH_URL ?? "");
  if (!origin || !["http:", "https:"].includes(origin.protocol)) return false;
  const link = new URL(
    appPath("/join/" + encodeURIComponent(id)),
    origin.origin,
  ).href;
  const subject = "Your LekhaVahi team invitation";
  const intro = `You’ve been invited to join ${business} as ${role}.`;
  const expiry = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(expiresAt);
  const instructions = `Use this email address to sign in or create an account. Once your email is verified and you sign in, LekhaVahi will open the business with your assigned role. This invitation expires on ${expiry}.`;
  const text = [
    intro,
    instructions,
    link,
    "If you weren’t expecting this invitation, you can ignore it.",
  ]
    .filter(Boolean)
    .join("\n\n");
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:${palette.background};color:${palette.carbon};font:16px/1.5 Arial,sans-serif">
    <div style="max-width:520px;margin:0 auto;padding:24px">
      <div style="background:${palette.forest};color:${palette.ivory};padding:18px 24px;font-weight:bold">LekhaVahi</div>
      <div style="background:${palette.white};padding:24px">
        <h1 style="font-size:24px">Join your business team</h1>
        <p>${escapeHtml(intro)}</p><p>${instructions}</p>
        <p><a href="${escapeHtml(link)}" style="display:inline-block;background:${palette.jade};color:${palette.white};padding:11px 17px;border-radius:8px;text-decoration:none;font-weight:bold">Join business</a></p>
        <p style="font-size:14px;overflow-wrap:anywhere">If the button doesn’t work, open this link:<br><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
        <p style="font-size:14px;color:${palette.secondaryInk}">If you weren’t expecting this invitation, you can ignore it.</p>
      </div>
    </div></body></html>`;
  return deliverEmail("noReply", { to, subject, html, text });
}
