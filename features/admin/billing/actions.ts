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
  assignOwnerPlan,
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
        let ownerId: string | undefined;
        if (typeof assignBusinessId === "string" && assignBusinessId) {
          await requireCurrentPermission(
            tx,
            actor.id,
            "businesses:entitlements",
          );
          const business = await tx.business.findUnique({
            where: { id: assignBusinessId },
            select: {
              ownerId: true,
              owner: { select: { billingAccount: true } },
            },
          });
          const account = business?.owner.billingAccount;
          if (
            !account ||
            account.updatedAt.toISOString() !== form.get("assignmentRevision")
          )
            return fail(
              "The owner’s plan changed. Reload before creating a plan.",
            );
          if (form.get("confirmOwner") !== "on")
            return fail("Confirm the change for all owned businesses.");
          ownerId = account.ownerId;
        }
        const configuration = parseConfiguration(
          form,
          permissions.map((row) => row.key),
          limits.map((row) => row.key),
        );
        if (typeof configuration === "string") return fail(configuration);
        if (id && configuration.limits.businesses != null) {
          const owners = await tx.billingAccount.findMany({
            where: { planId: id },
            select: {
              owner: { select: { _count: { select: { businesses: true } } } },
            },
          });
          const capacity = configuration.limits.businesses;
          if (owners.some(({ owner }) => owner._count.businesses > capacity))
            return fail(
              "The new capacity is below an existing owner’s business count.",
            );
        }
        if (
          ownerId &&
          configuration.limits.businesses != null &&
          (await tx.business.count({ where: { ownerId } })) >
            configuration.limits.businesses
        )
          return fail("The plan must cover all registered businesses.");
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
        if (ownerId) {
          await assignOwnerPlan(tx, ownerId, view);
          await tx.adminAuditLog.create({
            data: {
              actorId: actor.id,
              targetType: "user",
              targetId: ownerId,
              action: "OWNER_PLAN_ASSIGNED",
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
            owner: {
              select: { billingAccount: { include: { upgradeRequest: true } } },
            },
          },
        });
        const plan = await tx.subscriptionPlan.findUnique({
          where: { id: planId },
          include: planInclude,
        });
        const existing = business?.owner.billingAccount;
        if (!existing || !plan)
          return fail("Owner account or plan unavailable.");
        if (form.get("confirmOwner") !== "on")
          return fail("Confirm the change for all owned businesses.");
        if (!plan.active) return fail("Activate the plan before assigning it.");
        if (existing.updatedAt.toISOString() !== form.get("revision"))
          return fail("The owner’s plan changed. Reload before saving.");
        const request = existing.upgradeRequest;
        if (
          (request?.createdAt.toISOString() ?? "") !==
            (form.get("requestRevision") ?? "") ||
          (request &&
            (request.assignmentRevision !== form.get("revision") ||
              (request.planId === planId &&
                request.planRevision !== plan.revision)))
        )
          return fail(
            "The upgrade request changed. Reload before applying a plan.",
          );
        const view = toPlanView(plan);
        const approvingRequest = request !== null;
        const problem = await assignOwnerPlan(tx, existing.ownerId, view, {
          preserveOverrides: !approvingRequest,
        });
        if (problem) return fail(problem);
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "user",
            targetId: existing.ownerId,
            action: "OWNER_PLAN_ASSIGNED",
            detail: `${plan.name} · revision ${plan.revision}${
              approvingRequest ? " · customer upgrade request approved" : ""
            }`,
          },
        });
        return ok(
          approvingRequest
            ? "Upgrade approved for all owned businesses. Previous business overrides were reset."
            : "Plan assigned to all owned businesses. Business overrides retained.",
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
          include: {
            plan: { include: planInclude },
            business: {
              select: { owner: { select: { billingAccount: true } } },
            },
          },
        });
        const permissions = await tx.businessPermission.findMany({
          select: { key: true },
        });
        const limits = await tx.businessLimitDefinition.findMany({
          select: { key: true },
        });
        if (!assignment) return fail("Assign a plan before customizing it.");
        const account = assignment.business.owner.billingAccount;
        if (
          !account ||
          account.reviewRequired ||
          account.planId !== assignment.planId
        )
          return fail(
            "Review the owner’s subscription before editing overrides.",
          );
        if (assignment.updatedAt.toISOString() !== form.get("revision"))
          return fail("The business plan changed. Reload it before saving.");
        if (
          form.has("limit:businesses") ||
          form.getAll("permissions").includes("business.create")
        )
          return fail(
            "Change registration permissions and capacity on the owner plan.",
          );
        const desired = parseConfiguration(
          form,
          permissions.map((row) => row.key),
          limits
            .filter((row) => row.key !== "businesses")
            .map((row) => row.key),
        );
        if (typeof desired === "string") return fail(desired);
        const base = toPlanView(assignment.plan);
        if (base.permissions.includes("business.create"))
          desired.permissions.push("business.create");
        await tx.planUpgradeRequest.deleteMany({
          where: { accountOwnerId: account.ownerId },
        });
        await tx.billingAccount.update({
          where: { ownerId: account.ownerId },
          data: { updatedAt: new Date() },
        });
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

export async function resetBusinessPlan(
  businessId: string,
  _previous: SaveResult,
  form: FormData,
): Promise<SaveResult> {
  const actor = await requireAdmin("businesses:entitlements");
  if (form.get("confirmReset") !== "on")
    return fail("Confirm resetting this business to its assigned plan.");
  try {
    const result = await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(tx, actor.id, "businesses:entitlements");
        const assignment = await tx.businessEntitlement.findUnique({
          where: { businessId },
          include: {
            plan: { include: planInclude },
            business: {
              select: { owner: { select: { billingAccount: true } } },
            },
          },
        });
        if (!assignment)
          return fail("Assign a plan before resetting business overrides.");
        const account = assignment.business.owner.billingAccount;
        if (
          !account ||
          account.reviewRequired ||
          account.planId !== assignment.planId
        )
          return fail(
            "Review the owner’s subscription before resetting overrides.",
          );
        if (assignment.updatedAt.toISOString() !== form.get("revision"))
          return fail("The business plan changed. Reload it before resetting.");
        await tx.planUpgradeRequest.deleteMany({
          where: { accountOwnerId: account.ownerId },
        });
        await tx.billingAccount.update({
          where: { ownerId: account.ownerId },
          data: { updatedAt: new Date() },
        });
        const plan = toPlanView(assignment.plan);
        const data = snapshot(plan);
        await tx.businessEntitlement.update({
          where: { businessId },
          data,
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "business",
            targetId: businessId,
            action: "BUSINESS_ENTITLEMENTS_RESET",
            detail: `${plan.name} · business-specific overrides reset`,
          },
        });
        return ok(`Business reset to the ${plan.name} plan template.`);
      },
      { isolationLevel: "Serializable" },
    );
    if (result.success) revalidatePath("/admin", "layout");
    return result;
  } catch {
    return fail("Could not reset business overrides. Refresh and try again.");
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
