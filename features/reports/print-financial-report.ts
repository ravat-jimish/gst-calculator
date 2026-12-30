let finishPrinting: (() => void) | undefined;

export function printFinancialReport(id: string, filename: string) {
  const report = document.getElementById(id);
  if (!report) return;
  finishPrinting?.();
  const wide = [...report.querySelectorAll("thead tr")].some(
    (row) => row.children.length >= 8,
  );
  report.setAttribute(
    "data-print-financial-report",
    wide ? "wide" : "standard",
  );
  const previousTitle = document.title;
  document.title = filename;
  const reset = () => {
    report.removeAttribute("data-print-financial-report");
    if (document.title === filename) document.title = previousTitle;
    window.removeEventListener("afterprint", reset);
    finishPrinting = undefined;
  };
  finishPrinting = reset;
  window.addEventListener("afterprint", reset, { once: true });
  try {
    window.print();
  } catch (error) {
    reset();
    throw error;
  }
}
