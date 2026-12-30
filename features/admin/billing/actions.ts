"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "../access";
import type { ManagementResult } from "../actions";
import {
  buildOverrides,
  parseConfiguration,
  parseMetadata,
} from "./configuration";
import {
  planInclude,
  refreshAssignedBusinesses,
  requireCurrentPermission,
  snapshot,
  toPlanView,
} from "./store";

type SaveResult = ManagementResult & { id?: string };
const fail = (message: string): SaveResult => ({ success: false, message });
const ok = (message: string, id?: string): SaveResult => ({
  success: true,
  message,
  id,
});
const stableKey = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/;

export async function savePlan(
  id: string | null,
  _previous: SaveResult,
  form: FormData,
): Promise<SaveResult> {
  const actor = await requireAdmin("plans:manage");
  const details = parseMetadata(form);
  if (typeof details === "string") return fail(details);
  const assignBusinessId = form.get("assignBusinessId");
  const metadata = {
    ...details,
    customerVisible: !assignBusinessId && form.get("customerVisible") === "on",
  };
  if (
    assignBusinessId &&
    (id || typeof assignBusinessId !== "string" || !metadata.active)
  )
    return fail("Activate the new plan before assigning it to a business.");
  if (assignBusinessId) await requireAdmin("businesses:entitlements");
  try {
    const result = await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(tx, actor.id, "plans:manage");
        const permissions = await tx.businessPermission.findMany({
          select: { key: true },
        });
        const limits = await tx.businessLimitDefinition.findMany({
          select: { key: true },
        });
        const previous = id
          ? await tx.subscriptionPlan.findUnique({
              where: { id },
              select: { revision: true },
            })
          : null;
        const duplicate = await tx.subscriptionPlan.findFirst({
          where: {
            name: { equals: metadata.name, mode: "insensitive" },
            ...(id ? { id: { not: id } } : {}),
          },
          select: { id: true },
        });
        if (duplicate) return fail("A plan with this name already exists.");
        if (
          id &&
          (!previous || String(previous.revision) !== form.get("revision"))
        )
          return fail("This plan changed. Reload it before saving.");
        if (typeof assignBusinessId === "string" && assignBusinessId) {
          await requireCurrentPermission(
            tx,
            actor.id,
            "businesses:entitlements",
          );
          const business = await tx.business.findUnique({
            where: { id: assignBusinessId },
            select: { id: true, entitlement: { select: { updatedAt: true } } },
          });
          if (
            !business ||
            (business.entitlement?.updatedAt.toISOString() ?? "") !==
              form.get("assignmentRevision")
          )
            return fail(
              "Business assignment changed. Reload it before creating a plan.",
            );
        }
        const configuration = parseConfiguration(
          form,
          permissions.map((row) => row.key),
          limits.map((row) => row.key),
        );
        if (typeof configuration === "string") return fail(configuration);
        const plan = id
          ? await tx.subscriptionPlan.update({
              where: { id },
              data: { ...metadata, revision: { increment: 1 } },
            })
          : await tx.subscriptionPlan.create({ data: metadata });
        await tx.planPermission.deleteMany({ where: { planId: plan.id } });
        await tx.planLimit.deleteMany({ where: { planId: plan.id } });
        if (configuration.permissions.length)
          await tx.planPermission.createMany({
            data: configuration.permissions.map((permissionKey) => ({
              planId: plan.id,
              permissionKey,
            })),
          });
        if (limits.length)
          await tx.planLimit.createMany({
            data: limits.map(({ key }) => ({
              planId: plan.id,
              limitKey: key,
              value: configuration.limits[key],
            })),
          });
        const view = {
          ...metadata,
          ...configuration,
          id: plan.id,
          revision: plan.revision,
        };
        await refreshAssignedBusinesses(tx, view);
        if (typeof assignBusinessId === "string" && assignBusinessId) {
          const data = { planId: plan.id, ...snapshot(view) };
          await tx.planUpgradeRequest.deleteMany({
            where: { businessId: assignBusinessId },
          });
          await tx.businessEntitlement.upsert({
            where: { businessId: assignBusinessId },
            create: { businessId: assignBusinessId, ...data },
            update: data,
          });
          await tx.adminAuditLog.create({
            data: {
              actorId: actor.id,
              targetType: "business",
              targetId: assignBusinessId,
              action: "BUSINESS_PLAN_ASSIGNED",
              detail: `${plan.name} · created and assigned`,
            },
          });
        }
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "plan",
            targetId: plan.id,
            action: id ? "PLAN_UPDATED" : "PLAN_CREATED",
            detail: `${plan.name} · revision ${plan.revision} · ${configuration.permissions.length} permissions`,
          },
        });
        return ok(
          id
            ? "Plan saved. Assigned business snapshots refreshed."
            : assignBusinessId
              ? "Custom plan created and assigned."
              : "Plan created.",
          plan.id,
        );
      },
      { isolationLevel: "Serializable", timeout: 20000 },
    );
    if (result.success) revalidatePath("/admin", "layout");
    return result;
  } catch {
    return fail("Could not save the plan. Refresh and try again.");
  }
}

export async function assignBusinessPlan(
  businessId: string,
  _previous: SaveResult,
  form: FormData,
): Promise<SaveResult> {
  const actor = await requireAdmin("businesses:entitlements");
  const planId = form.get("planId");
  if (typeof planId !== "string" || !planId)
    return fail("Choose a subscription plan.");
  try {
    const result = await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(tx, actor.id, "businesses:entitlements");
        const business = await tx.business.findUnique({
          where: { id: businessId },
          select: {
            id: true,
            entitlement: { select: { updatedAt: true, planId: true } },
          },
        });
        const plan = await tx.subscriptionPlan.findUnique({
          where: { id: planId },
          include: planInclude,
        });
        const existing = business?.entitlement;
        if (!business || !plan) return fail("Business or plan unavailable.");
        if (!plan.active && existing?.planId !== planId)
          return fail(
            "Activate the plan before assigning it to another business.",
          );
        if ((existing?.updatedAt.toISOString() ?? "") !== form.get("revision"))
          return fail("This assignment changed. Reload it before saving.");
        const requested = form.get("requestRevision");
        if (requested) {
          const request = await tx.planUpgradeRequest.findUnique({
            where: { businessId },
          });
          if (
            !request ||
            request.createdAt.toISOString() !== requested ||
            request.assignmentRevision !== form.get("revision") ||
            (request.planId === planId &&
              request.planRevision !== plan.revision)
          )
            return fail(
              "The upgrade request changed. Reload before applying a plan.",
            );
        }
        const data = { planId, ...snapshot(toPlanView(plan)) };
        await tx.planUpgradeRequest.deleteMany({ where: { businessId } });
        await tx.businessEntitlement.upsert({
          where: { businessId },
          create: { businessId, ...data },
          update: data,
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "business",
            targetId: businessId,
            action: "BUSINESS_PLAN_ASSIGNED",
            detail: `${plan.name} · revision ${plan.revision}`,
          },
        });
        return ok(
          "Business plan assigned using the template permissions and limits.",
        );
      },
      { isolationLevel: "Serializable" },
    );
    if (result.success) revalidatePath("/admin", "layout");
    return result;
  } catch {
    return fail("Could not assign the plan. Refresh and try again.");
  }
}

export async function customizeBusinessPlan(
  businessId: string,
  _previous: SaveResult,
  form: FormData,
): Promise<SaveResult> {
  const actor = await requireAdmin("businesses:entitlements");
  try {
    const result = await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(tx, actor.id, "businesses:entitlements");
        const assignment = await tx.businessEntitlement.findUnique({
          where: { businessId },
          include: { plan: { include: planInclude } },
        });
        const permissions = await tx.businessPermission.findMany({
          select: { key: true },
        });
        const limits = await tx.businessLimitDefinition.findMany({
          select: { key: true },
        });
        if (!assignment) return fail("Assign a plan before customizing it.");
        if (assignment.updatedAt.toISOString() !== form.get("revision"))
          return fail("The business plan changed. Reload it before saving.");
        const desired = parseConfiguration(
          form,
          permissions.map((row) => row.key),
          limits.map((row) => row.key),
        );
        if (typeof desired === "string") return fail(desired);
        const base = toPlanView(assignment.plan);
        await tx.planUpgradeRequest.deleteMany({ where: { businessId } });
        const overrides = buildOverrides(base, desired);
        const data = snapshot(
          base,
          overrides.permissionOverrides,
          overrides.limitOverrides,
        );
        await tx.businessEntitlement.update({ where: { businessId }, data });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "business",
            targetId: businessId,
            action: "BUSINESS_ENTITLEMENTS_UPDATED",
            detail: `${base.name} · ${Object.keys(overrides.permissionOverrides).length} permission overrides · ${Object.keys(overrides.limitOverrides).length} limit overrides`,
          },
        });
        return ok(
          data.customized
            ? "Custom business permissions and limits saved."
            : "Business now follows the plan template.",
        );
      },
      { isolationLevel: "Serializable" },
    );
    if (result.success) revalidatePath("/admin", "layout");
    return result;
  } catch {
    return fail(
      "Could not customize the business plan. Refresh and try again.",
    );
  }
}

export async function saveBusinessFeature(
  key: string | null,
  _previous: SaveResult,
  form: FormData,
): Promise<SaveResult> {
  const actor = await requireAdmin("business_catalogue:manage");
  const featureKey = key ?? String(form.get("key") ?? "").trim();
  const label = String(form.get("label") ?? "").trim();
  const section = String(form.get("section") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  if (
    featureKey === "new" ||
    featureKey.length > 100 ||
    !stableKey.test(featureKey) ||
    !label ||
    label.length > 100 ||
    !section ||
    section.length > 60 ||
    description.length > 300
  )
    return fail(
      "Enter a valid identifier, feature name, group and description.",
    );
  try {
    await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(
          tx,
          actor.id,
          "business_catalogue:manage",
        );
        const data = { label, section, description };
        if (key) await tx.businessFeature.update({ where: { key }, data });
        else
          await tx.businessFeature.create({
            data: { key: featureKey, ...data },
          });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "business_feature",
            targetId: featureKey,
            action: key
              ? "BUSINESS_FEATURE_UPDATED"
              : "BUSINESS_FEATURE_CREATED",
            detail: label,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return fail(
      "Could not save the business feature. Check that the identifier is unique.",
    );
  }
  revalidatePath("/admin", "layout");
  return ok("Business feature saved.", featureKey);
}

export async function saveBusinessPermission(
  featureKey: string,
  key: string | null,
  _previous: SaveResult,
  form: FormData,
): Promise<SaveResult> {
  const actor = await requireAdmin("business_catalogue:manage");
  const permissionKey =
    key ?? `${featureKey}.${String(form.get("action") ?? "").trim()}`;
  const label = String(form.get("label") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  if (
    permissionKey.length > 150 ||
    !stableKey.test(permissionKey) ||
    !label ||
    label.length > 100 ||
    description.length > 300
  )
    return fail("Enter a valid action identifier, label and description.");
  try {
    await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(
          tx,
          actor.id,
          "business_catalogue:manage",
        );
        const data = { label, description };
        if (key)
          await tx.businessPermission.update({
            where: { key, featureKey },
            data,
          });
        else
          await tx.businessPermission.create({
            data: { key: permissionKey, featureKey, planned: true, ...data },
          });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "business_permission",
            targetId: permissionKey,
            action: key
              ? "BUSINESS_PERMISSION_UPDATED"
              : "BUSINESS_PERMISSION_CREATED",
            detail: label,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return fail(
      "Could not save this action. Check that the identifier is unique.",
    );
  }
  revalidatePath("/admin", "layout");
  return ok("Business permission saved.", permissionKey);
}

export async function saveLimitDefinition(
  key: string,
  _previous: SaveResult,
  form: FormData,
): Promise<SaveResult> {
  const actor = await requireAdmin("business_catalogue:manage");
  const label = String(form.get("label") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  if (!key || !label || label.length > 100 || description.length > 300)
    return fail("Enter a valid limit name and description.");
  try {
    await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(
          tx,
          actor.id,
          "business_catalogue:manage",
        );
        await tx.businessLimitDefinition.update({
          where: { key },
          data: { label, description },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "business_limit",
            targetId: key,
            action: "BUSINESS_LIMIT_UPDATED",
            detail: label,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return fail("Could not save this limit definition.");
  }
  revalidatePath("/admin", "layout");
  return ok("Limit definition saved.");
}
