export function downloadReportCsv(
  filename: string,
  rows: readonly (readonly (string | number)[])[],
) {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => {
          const value =
            typeof cell === "string" && /^\s*[=+@\-\t\r\n]/.test(cell)
              ? "'" + cell
              : String(cell);
          return '"' + value.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
