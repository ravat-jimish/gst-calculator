"use server";

import { registerBusiness } from "./register-business";

import { accessFor, permits } from "@/features/business-team/access";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { getCustomerSession } from "@/lib/customer-session";
import { validateRegistration, businessDetailsUrl } from "@/lib/business";
import { db } from "@/lib/db";
import { cachedBusinessSelect, type LedgerWrite } from "@/lib/ledger-data";
import type { PeriodKind } from "@/lib/period";
import { viewUrl } from "@/lib/views";

export async function updateProfile(form: FormData): Promise<LedgerWrite> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return "Sign in again to update your profile.";

  const name = String(form.get("name") ?? "").trim();
  const contactPhone = String(form.get("contactPhone") ?? "").trim();
  const jobTitle = String(form.get("jobTitle") ?? "").trim();
  if (!name || name.length > 100)
    return "Enter a name with up to 100 characters.";
  if (
    contactPhone.length > 32 ||
    (contactPhone && !/^\+?[\d ().-]+$/.test(contactPhone))
  ) {
    return "Enter a phone number using digits, spaces, or standard phone punctuation.";
  }
  if (contactPhone && contactPhone.replace(/\D/g, "").length < 5)
    return "Enter a valid phone number.";
  if (jobTitle.length > 100)
    return "Keep the job title to 100 characters or fewer.";

  const account = await db.user.findUnique({
    where: { id: session.user.id },
    select: { deletionScheduledAt: true },
  });
  if (!account || account.deletionScheduledAt)
    return "Cancel the scheduled account closure before changing your profile.";

  const profile = await db.user.update({
    where: { id: session.user.id },
    data: {
      name,
      contactPhone: contactPhone || null,
      jobTitle: jobTitle || null,
    },
    select: { name: true, contactPhone: true, jobTitle: true },
  });
  return { change: { kind: "profile", value: profile } };
}

export async function saveBusiness(
  context: {
    month: string;
    period: PeriodKind;
    activeBusinessId: string;
    fromSettings: boolean;
    editingId?: string;
  },
  form: FormData,
): Promise<LedgerWrite> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session)
    return "Your session has expired. Sign in again to save this business.";
  const name = String(form.get("name") ?? "").trim();
  const gstin = String(form.get("gstin") ?? "")
    .trim()
    .toUpperCase();
  const ownerName = String(form.get("ownerName") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  const constitution = String(form.get("constitution") ?? "");
  const data = {
    name,
    gstin,
    ownerName: ownerName || null,
    address: address || null,
    constitution: constitution || null,
  };
  const invalid = validateRegistration(data, !context.editingId);
  if (invalid) return invalid;
  let business;
  try {
    business = await db.$transaction(
      async (tx) => {
        if (context.editingId) {
          const scope = await accessFor(context.editingId, session.user.id, tx);
          if (!scope || !permits(scope.access, "business.edit")) return null;
          return tx.business.update({
            where: { id: context.editingId, suspendedAt: null },
            data,
            select: cachedBusinessSelect,
          });
        }
        return registerBusiness(tx, session.user.id, data);
      },
      { isolationLevel: "Serializable" },
    );
    if (!business)
      return "Your role or subscription plan does not allow this business change.";
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002")
        return "That GSTIN is already registered on your account.";
      if (error.code === "P2025") return "This business is unavailable.";
      if (error.code === "P2003")
        return "Your account is unavailable. Sign in again to save this business.";
    }
    console.error("LekhaVahi business write failed", {
      operation: context.editingId ? "update" : "create",
      errorName: error instanceof Error ? error.name : "UnknownError",
      code:
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code
          : undefined,
    });
    return "Could not save the business. Try again in a moment.";
  }
  if (!context.editingId) revalidatePath("/", "layout");
  const destination = context.editingId
    ? businessDetailsUrl(
        business.id,
        context.activeBusinessId,
        context.month,
        false,
        context.period,
      )
    : viewUrl(
        context.fromSettings ? "settings" : "dashboard",
        business.id,
        context.month,
        "business",
        context.period,
      );
  return {
    change: { kind: "business", value: business },
    destination,
    selection: context.editingId
      ? undefined
      : {
          businessId: business.id,
          month: context.month,
          period: context.period,
        },
  };
}
