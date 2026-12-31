import type { PeriodKind } from "./period";

export const businessConstitutions = [
  "Sole proprietorship",
  "Partnership",
  "Limited liability partnership (LLP)",
  "Private limited company",
  "Public limited company",
  "One person company (OPC)",
  "Hindu undivided family (HUF)",
  "Trust or society",
  "Other",
];

export const gstinPattern =
  "[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]";

export function validateRegistration(
  {
    name,
    gstin,
    address,
    ownerName,
    constitution,
  }: Omit<BusinessDetails, "id">,
  requireAddress = true,
) {
  if (!name.trim() || name.length > 100)
    return "Enter a business name of up to 100 characters.";
  if (!new RegExp("^" + gstinPattern + "$").test(gstin))
    return "Enter the 15-character GSTIN from your registration certificate.";
  if (requireAddress && !address?.trim())
    return "Enter the registered business address.";
  if ((ownerName?.length ?? 0) > 100 || (address?.length ?? 0) > 500)
    return "Use up to 100 characters for the owner name and 500 for the address.";
  if (constitution && !businessConstitutions.includes(constitution))
    return "Choose a valid business type.";
  return null;
}

export type BusinessDetails = {
  id: string;
  name: string;
  gstin: string;
  ownerName: string | null;
  address: string | null;
  constitution: string | null;
};

export function businessDetailsUrl(
  id: string,
  activeBusinessId: string,
  month: string,
  editing = false,
  period?: PeriodKind,
) {
  return (
    "/settings/business/" + encodeURIComponent(id) + (editing ? "/edit" : "")
  );
}
