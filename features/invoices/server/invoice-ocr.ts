import { createCanvas } from "@napi-rs/canvas";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createWorker, type Worker } from "tesseract.js";

const requirePackage = createRequire(join(process.cwd(), "package.json"));
const maxPages = 5;
const maxText = 24_000;
const maxPixels = 2_500_000;

type TextFragment = {
  str: string;
  transform: number[];
  width: number;
  height: number;
};

function layoutText(items: TextFragment[]) {
  const fragments = items
    .filter((item) => item.str.trim())
    .sort((a, b) => b.transform[5] - a.transform[5]);
  const rows: { y: number; fragments: TextFragment[] }[] = [];
  for (const fragment of fragments) {
    const y = fragment.transform[5];
    const row = rows.at(-1);
    if (row && Math.abs(row.y - y) <= 2.5) row.fragments.push(fragment);
    else rows.push({ y, fragments: [fragment] });
  }
  return rows
    .map(({ fragments }) => {
      fragments.sort((a, b) => a.transform[4] - b.transform[4]);
      return fragments
        .map((fragment, index) => {
          const previous = fragments[index - 1];
          if (!previous) return fragment.str.trim();
          const gap =
            fragment.transform[4] - previous.transform[4] - previous.width;
          const separator =
            gap > 12
              ? "\t"
              : gap > 1 || /\s$/.test(previous.str) || /^\s/.test(fragment.str)
                ? " "
                : "";
          return separator + fragment.str.trim();
        })
        .join("");
    })
    .join("\n");
}

export async function extractInvoiceText(bytes: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const assets = dirname(requirePackage.resolve("pdfjs-dist/package.json"));
  const loading = getDocument({
    data: bytes,
    useSystemFonts: true,
    disableFontFace: true,
    maxImageSize: 16_000_000,
    cMapUrl: join(assets, "cmaps") + "/",
    cMapPacked: true,
    standardFontDataUrl: join(assets, "standard_fonts") + "/",
    iccUrl: join(assets, "iccs") + "/",
    wasmUrl: join(assets, "wasm") + "/",
  });
  let worker: Worker | undefined;
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pageCount = 0;
  let scannedPages = 0;
  const pages: string[] = [];
  const result = (async () => {
    const document = await loading.promise;
    pageCount = document.numPages;
    for (
      let index = 1;
      index <= Math.min(document.numPages, maxPages);
      index++
    ) {
      if (finished) break;
      const page = await document.getPage(index);
      const content = await page.getTextContent();
      const embedded = layoutText(
        content.items.filter((item) => "str" in item),
      );
      if (
        /\b(?:invoice|gstin|taxable)\b/i.test(embedded) &&
        embedded.replace(/\s/g, "").length >= 45
      ) {
        pages.push(embedded);
      } else {
        if (!worker) {
          worker = await createWorker("eng", 1, {
            langPath: join(
              dirname(requirePackage.resolve("@tesseract.js-data/eng")),
              "4.0.0_best_int",
            ),
            cacheMethod: "none",
            errorHandler: () => {},
          });
          if (finished) break;
        }
        const original = page.getViewport({ scale: 1 });
        const scale = Math.min(
          3,
          Math.sqrt(maxPixels / (original.width * original.height)),
          2400 / Math.max(original.width, original.height),
        );
        const viewport = page.getViewport({ scale });
        const canvas = createCanvas(
          Math.max(1, Math.ceil(viewport.width)),
          Math.max(1, Math.ceil(viewport.height)),
        );
        await page.render({
          canvas: null,
          canvasContext: canvas.getContext(
            "2d",
          ) as unknown as CanvasRenderingContext2D,
          viewport,
        }).promise;
        if (finished) break;
        const recognition = await worker.recognize(
          canvas.toBuffer("image/png"),
        );
        pages.push(recognition.data.text.trim() || embedded);
        scannedPages++;
      }
      page.cleanup();
    }
    return {
      text: pages.join("\n").slice(0, maxText),
      scannedPages,
      pagesRead: pages.length,
      pageCount: document.numPages,
    };
  })();
  try {
    return await Promise.race([
      result,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Invoice scan timed out")),
          45_000,
        );
      }),
    ]);
  } catch (error) {
    if (!pageCount) throw error;
    console.error("Invoice OCR stopped before reading all pages", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      code: (error as NodeJS.ErrnoException | undefined)?.code,
    });
    return {
      text: pages.join("\n").slice(0, maxText),
      scannedPages,
      pagesRead: pages.length,
      pageCount,
    };
  } finally {
    finished = true;
    clearTimeout(timer);
    if (worker) await worker.terminate();
    else void result.finally(() => worker?.terminate()).catch(() => {});
    await loading.destroy().catch(() => {});
  }
}
