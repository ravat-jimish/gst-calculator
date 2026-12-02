import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { parseInvoice } from "./parse-invoice";

type Extraction = ReturnType<typeof parseInvoice> & {
  pagesRead: number;
  pageCount: number;
  scannedPages: number;
};
type Draft = {
  id: string;
  ownerId: string;
  businessId: string;
  digest: string;
  expires: number;
  extraction: Extraction;
};
function sign(payload: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Invoice draft signing is unavailable.");
  return createHmac("sha256", secret)
    .update("gst-ledger-invoice-draft:" + payload)
    .digest();
}

export async function isInvoicePdf(file: unknown): Promise<boolean> {
  if (!(file instanceof File)) return false;
  const head = Buffer.from(await file.slice(0, 5).arrayBuffer()).toString(
    "ascii",
  );
  return head === "%PDF-";
}

export function createInvoiceDraft(
  ownerId: string,
  businessId: string,
  bytes: Uint8Array,
  extraction: Extraction,
) {
  const draft: Draft = {
    id: randomUUID(),
    ownerId,
    businessId,
    digest: createHash("sha256").update(bytes).digest("hex"),
    expires: Date.now() + 2 * 60 * 60 * 1000,
    extraction,
  };
  const payload = Buffer.from(JSON.stringify(draft)).toString("base64url");
  return payload + "." + sign(payload).toString("base64url");
}

export function verifyInvoiceDraft(
  token: string,
  ownerId: string,
  businessId: string,
  bytes: Uint8Array,
): Draft | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || payload.length > 30_000)
    return null;
  const actual = Buffer.from(signature, "base64url");
  const expected = sign(payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return null;
  let draft: Draft;
  try {
    draft = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const digest = createHash("sha256").update(bytes).digest("hex");
  return draft.ownerId === ownerId &&
    draft.businessId === businessId &&
    draft.expires > Date.now() &&
    draft.digest === digest
    ? draft
    : null;
}
