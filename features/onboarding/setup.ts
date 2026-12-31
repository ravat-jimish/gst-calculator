import { validateRegistration } from "@/lib/business";

export const steps = [
  "welcome",
  "profile",
  "business",
  "settings",
  "review",
] as const;
export type Step = (typeof steps)[number];
export type Draft = {
  name: string;
  jobTitle: string;
  businessName: string;
  gstin: string;
  address: string;
  constitution: string;
  template: "modern" | "classic" | "minimal";
  period: "monthly" | "quarterly";
  skipped: boolean;
};

export const defaults: Draft = {
  name: "",
  jobTitle: "",
  businessName: "",
  gstin: "",
  address: "",
  constitution: "",
  template: "modern",
  period: "monthly",
  skipped: true,
};

export function parseDraft(value: unknown): Draft | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Draft;
  const fields = {
    name: 100,
    jobTitle: 100,
    businessName: 100,
    gstin: 15,
    address: 500,
    constitution: 100,
  } as const;
  const draft = { ...defaults };
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const field = input[key];
    if (typeof field !== "string" || field.length > fields[key]) return null;
    draft[key] = field;
  }
  if (
    !["modern", "classic", "minimal"].includes(input.template) ||
    !["monthly", "quarterly"].includes(input.period) ||
    typeof input.skipped !== "boolean"
  )
    return null;
  return {
    ...draft,
    template: input.template,
    period: input.period,
    skipped: input.skipped,
  };
}

export function registration(draft: Draft) {
  return {
    name: draft.businessName.trim(),
    gstin: draft.gstin.trim().toUpperCase(),
    address: draft.address.trim(),
    constitution: draft.constitution || null,
    ownerName: draft.name.trim(),
  };
}

export function validateStep(step: Step, draft: Draft) {
  if (step === "welcome") return null;
  if (!draft.name.trim()) return "Enter your full name.";
  if (step === "profile") return null;
  return validateRegistration(registration(draft));
}
