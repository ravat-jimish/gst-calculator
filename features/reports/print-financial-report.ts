import { fileBlob, saveFile } from "@/features/exports/client";
import type { ExportFile } from "@/features/exports/contract";

let finishPrinting: (() => void) | undefined;

export function printFinancialReport(file: ExportFile) {
  finishPrinting?.();
  if (!navigator.pdfViewerEnabled) {
    saveFile(file);
    return;
  }
  const url = URL.createObjectURL(fileBlob(file));
  const frame = document.createElement("iframe");
  frame.title = file.name;
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0";
  const previousTitle = document.title;
  const title = file.name.replace(/\.pdf$/, "");
  const reset = () => {
    frame.remove();
    URL.revokeObjectURL(url);
    if (document.title === title) document.title = previousTitle;
    window.removeEventListener("afterprint", reset);
    finishPrinting = undefined;
  };
  finishPrinting = reset;
  window.addEventListener("afterprint", reset, { once: true });
  frame.onload = () => {
    try {
      const viewer = frame.contentWindow;
      if (!viewer) throw new Error("PDF viewer unavailable");
      document.title = title;
      viewer.addEventListener("afterprint", reset, { once: true });
      viewer.focus();
      viewer.print();
    } catch {
      reset();
      saveFile(file);
    }
  };
  frame.onerror = () => {
    reset();
    saveFile(file);
  };
  frame.src = url;
  document.body.appendChild(frame);
}
