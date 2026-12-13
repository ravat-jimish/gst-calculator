export function printFinancialReport(id: string) {
  const report = document.getElementById(id);
  if (!report) return;
  const wide = [...report.querySelectorAll("thead tr")].some((row) => row.children.length >= 8);
  report.setAttribute("data-print-financial-report", wide ? "wide" : "standard");
  window.addEventListener("afterprint", () => report.removeAttribute("data-print-financial-report"), { once: true });
  window.print();
}
