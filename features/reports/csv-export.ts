export function reportCsv(rows: readonly (readonly (string | number)[])[]) {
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
  return new TextEncoder().encode("\ufeff" + csv);
}
