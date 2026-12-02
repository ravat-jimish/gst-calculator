export const phoneOnlyEmailSuffix = "@phone.gst-ledger.invalid";

export function normalizeIndianPhone(input: string) {
  const value = input.trim().replace(/[\s()-]/g, "");
  const match = value.match(/^(?:\+?91)?([6-9]\d{9})$/);
  return match ? "+91" + match[1] : null;
}
