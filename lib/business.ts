import { viewUrl } from "./views";
import type { PeriodKind } from "./period";

export const businessConstitutions = [
  "Sole proprietorship", "Partnership", "Limited liability partnership (LLP)",
  "Private limited company", "Public limited company", "One person company (OPC)",
  "Hindu undivided family (HUF)", "Trust or society", "Other",
];

export type BusinessDetails = {
  id: string;
  name: string;
  gstin: string;
  ownerName: string | null;
  address: string | null;
  constitution: string | null;
};

export function businessDetailsUrl(id: string, activeBusinessId: string, month: string, editing = false, period?: PeriodKind) {
  const details = new URLSearchParams({ details: id });
  if (editing) details.set("edit", "1");
  return viewUrl("settings", activeBusinessId, month, "business", period) + "&" + details;
}
