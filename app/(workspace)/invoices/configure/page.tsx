import { redirect } from "next/navigation";
import { invoiceSettingsPath } from "@/lib/views";

export default function Page() {
  redirect(invoiceSettingsPath);
}
