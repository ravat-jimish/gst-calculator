import { palette } from "@/lib/palette";
import { after } from "next/server";

export type EmailKind =
  "verify" | "reset" | "adminReset" | "approveChange" | "linkCode";
export type EmailSender = "auth" | "noReply";

const content = {
  verify: {
    subject: "Verify your email for LekhaVahi",
    title: "Verify your email",
    intro: "Confirm this email address to use it with your LekhaVahi account.",
    button: "Verify email",
  },
  reset: {
    subject: "Set or reset your LekhaVahi password",
    title: "Set or reset your password",
    intro:
      "Use the secure link below to choose a password for your LekhaVahi account.",
    button: "Choose a password",
  },
  adminReset: {
    subject: "Reset your LekhaVahi administrator password",
    title: "Reset administrator password",
    intro:
      "Use the secure link to set a new password for your LekhaVahi administrator account.",
    button: "Reset admin password",
  },
  approveChange: {
    subject: "Approve your LekhaVahi email change",
    title: "Approve your email change",
    intro:
      "Approve this request from your current email address. We’ll then send a verification link to your new address.",
    button: "Approve change",
  },
  linkCode: {
    subject: "Your LekhaVahi email verification code",
    title: "Verify your email address",
    intro: "Enter this code in LekhaVahi to link this email to your account.",
    button: "",
  },
};

export function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] ?? char,
  );
}

export function queueEmail(
  sender: EmailSender,
  kind: EmailKind,
  to: string,
  action: string,
  newEmail?: string,
) {
  const { subject, title, intro, button } = content[kind];
  const account = newEmail ? `New email address: ${newEmail}` : "";
  const expiry =
    kind === "linkCode"
      ? "This code expires in 10 minutes."
      : "This link expires in 30 minutes.";
  const ignore = "If you didn’t request this, you can ignore this email.";
  const text = [title, intro, account, action, expiry, ignore]
    .filter(Boolean)
    .join("\n\n");
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:${palette.background};color:${palette.carbon};font:16px/1.5 Arial,sans-serif">
    <div style="max-width:520px;margin:0 auto;padding:30px 16px">
      <div style="background:${palette.jade};color:${palette.white};border-radius:14px 14px 0 0;padding:18px 24px;font-weight:bold">LekhaVahi</div>
      <div style="background:${palette.white};border:1px solid ${palette.border};border-top:0;border-radius:0 0 14px 14px;padding:24px">
        <h1 style="margin:0 0 12px;font-size:24px">${title}</h1>
        <p>${intro}</p>${account ? `<p>${escapeHtml(account)}</p>` : ""}
        ${
          kind === "linkCode"
            ? `<div style="background:${palette.sage};color:${palette.jade};padding:12px 16px;letter-spacing:6px;font-size:25px;font-weight:bold">${escapeHtml(action)}</div>`
            : `<p><a href="${escapeHtml(action)}" style="display:inline-block;background:${palette.jade};color:${palette.white};padding:11px 17px;border-radius:8px;text-decoration:none;font-weight:bold">${button}</a></p>
            <p style="font-size:13px;overflow-wrap:anywhere">If the button doesn’t work, use this link:<br><a href="${escapeHtml(action)}">${escapeHtml(action)}</a></p>`
        }
        <p style="font-size:14px;color:${palette.secondaryInk}">${expiry} ${ignore}</p>
      </div>
    </div></body></html>`;
  after(async () => {
    await deliverEmail(sender, { to, subject, html, text });
  });
}

export async function deliverEmail(
  sender: EmailSender,
  {
    to,
    subject,
    html,
    text,
  }: { to: string; subject: string; html: string; text: string },
) {
  const apiKey = process.env.RESEND_API_KEY;
  const senderSetting =
    sender === "auth" ? "RESEND_AUTH_FROM_EMAIL" : "RESEND_NO_REPLY_FROM_EMAIL";
  const from = process.env[senderSetting] ?? process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    console.error(
      `Email unavailable: configure RESEND_API_KEY and ${senderSetting} (or the legacy RESEND_FROM_EMAIL).`,
    );
    return false;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok)
      console.error(
        `Email delivery rejected by Resend (HTTP ${response.status}).`,
      );
    return response.ok;
  } catch {
    console.error("Email delivery could not reach Resend.");
    return false;
  }
}
