import { getCustomerSession } from "@/lib/customer-session";
import {
  accessFor,
  permits,
  invoicePermission,
} from "@/features/business-team/access";
import { maxInvoiceBytes } from "@/features/invoices/domain/invoice-draft";
import { extractInvoiceText } from "@/features/invoices/server/invoice-ocr";
import {
  createInvoiceDraft,
  isInvoicePdf,
} from "@/features/invoices/server/invoice-token";
import { parseInvoice } from "@/features/invoices/server/parse-invoice";

export const runtime = "nodejs";
export const maxDuration = 60;

let activeScans = 0;

export async function POST(request: Request) {
  const session = await getCustomerSession({ headers: request.headers });
  if (!session)
    return Response.json(
      { error: "Sign in to scan invoices." },
      { status: 401 },
    );
  if (
    Number(request.headers.get("content-length")) >
    maxInvoiceBytes + 65_536
  ) {
    return Response.json(
      { error: "Choose a PDF up to 10 MB." },
      { status: 413 },
    );
  }
  let received = 0;
  const body = request.body?.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > maxInvoiceBytes + 65_536)
          controller.error(new Error("PDF upload exceeds the size limit."));
        else controller.enqueue(chunk);
      },
    }),
  );
  const form = await new Response(body, { headers: request.headers })
    .formData()
    .catch(() => null);
  if (received > maxInvoiceBytes + 65_536) {
    return Response.json(
      { error: "Choose a PDF up to 10 MB." },
      { status: 413 },
    );
  }
  const businessId = form?.get("businessId");
  const type = form?.get("type");
  const pdf = form?.get("pdf");
  if (
    typeof businessId !== "string" ||
    (type !== "SALE" && type !== "PURCHASE")
  ) {
    return Response.json(
      { error: "Choose a business and invoice type." },
      { status: 400 },
    );
  }
  const context = await accessFor(businessId, session.user.id);
  const business = context?.business;
  if (!business || !permits(context?.access, invoicePermission(type, "upload")))
    return Response.json(
      { error: "This business is unavailable." },
      { status: 404 },
    );
  if (
    !(pdf instanceof File) ||
    pdf.size > maxInvoiceBytes ||
    !(await isInvoicePdf(pdf))
  ) {
    return Response.json(
      { error: "Choose a valid PDF up to 10 MB." },
      { status: 400 },
    );
  }
  if (activeScans >= 2) {
    return Response.json(
      { error: "Invoice scanning is busy. Try again shortly." },
      { status: 503 },
    );
  }
  activeScans++;
  try {
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    const scan = await extractInvoiceText(bytes.slice());
    const extraction = {
      ...parseInvoice(scan.text, type),
      pagesRead: scan.pagesRead,
      pageCount: scan.pageCount,
      scannedPages: scan.scannedPages,
    };
    if (!scan.text.trim())
      extraction.warnings.push(
        "No invoice text was read. Enter the details manually to save this PDF.",
      );
    if (scan.pageCount > scan.pagesRead)
      extraction.warnings.push(
        `Scanned the first ${scan.pagesRead} pages. Review the full PDF before saving.`,
      );
    const { invoice, date, amount, rate, supply } = extraction.fields;
    if (
      scan.text.trim() &&
      (!invoice || !date || !amount || !rate || !supply)
    ) {
      extraction.warnings.push(
        "Some invoice details could not be confirmed. Check or complete the form before saving.",
      );
    }
    const token = createInvoiceDraft(
      session.user.id,
      business.id,
      bytes,
      extraction,
    );
    return Response.json({
      fields: extraction.fields,
      warnings: extraction.warnings,
      token,
    });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    if (errorName === "PasswordException") {
      return Response.json(
        { error: "This PDF is password protected. Upload an unlocked copy." },
        { status: 422 },
      );
    }
    if (errorName === "InvalidPDFException") {
      return Response.json(
        { error: "This PDF appears damaged or incomplete. Try another copy." },
        { status: 422 },
      );
    }
    console.error("Invoice extraction failed", {
      errorName,
      code: (error as NodeJS.ErrnoException | undefined)?.code,
    });
    return Response.json(
      {
        error:
          "Invoice scanning is temporarily unavailable. Try again or enter the invoice manually.",
      },
      { status: 503 },
    );
  } finally {
    activeScans--;
  }
}
