import { exportDocument } from "./actions";
import type { FileRequest, ExportFile } from "./contract";

export async function requestFile(businessId: string, request: FileRequest) {
  const result = await exportDocument(businessId, request);
  if (typeof result === "string") throw new Error(result);
  return result;
}

export function fileBlob(file: ExportFile) {
  return new Blob([new Uint8Array(file.bytes)], {
    type: file.name.endsWith(".csv")
      ? "text/csv;charset=utf-8"
      : "application/pdf",
  });
}

export function saveFile(file: ExportFile) {
  const url = URL.createObjectURL(fileBlob(file));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
