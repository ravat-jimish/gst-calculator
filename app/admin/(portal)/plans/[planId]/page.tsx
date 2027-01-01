import { AdminLink as Link } from "@/features/admin/admin-link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { db } from "@/lib/db";
import {
  catalogue,
  planInclude,
  toPlanView,
} from "@/features/admin/billing/store";
import { PlanEditor } from "@/features/admin/billing/plan-editor";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ planId: string }>;
  searchParams: Promise<{ copy?: string; business?: string }>;
}) {
  const actor = await requireAdmin("plans:read");
  const { planId } = await params;
  const { copy, business: businessId } = await searchParams;
  const canEdit = hasAdminPermission(actor.access, "plans:manage");
  if (planId === "new" && !canEdit) notFound();
  const assignToBusiness = planId === "new" && typeof businessId === "string";
  if (assignToBusiness) await requireAdmin("businesses:entitlements");
  const sourceId =
    planId === "new" ? (typeof copy === "string" ? copy : undefined) : planId;
  const [record, { features, limits }, business] = await Promise.all([
    sourceId
      ? db.subscriptionPlan.findUnique({
          where: { id: sourceId },
          include: planInclude,
        })
      : Promise.resolve(null),
    catalogue(),
    assignToBusiness
      ? db.business.findUnique({
          where: { id: businessId },
          select: {
            id: true,
            name: true,
            owner: {
              select: {
                name: true,
                _count: { select: { businesses: true } },
                billingAccount: { include: { plan: { include: planInclude } } },
              },
            },
          },
        })
      : Promise.resolve(null),
  ]);
  if ((sourceId && !record) || (assignToBusiness && !business)) notFound();
  const view = record ? toPlanView(record) : null;
  const plan = planId !== "new" ? view : null;
  const account = business?.owner.billingAccount;
  const prefills = account?.plan ? toPlanView(account.plan) : view;
  const assignBusiness = business
    ? {
        id: business.id,
        name: business.name,
        revision: account?.updatedAt.toISOString() ?? "",
        ownerName: business.owner.name,
        count: business.owner._count.businesses,
      }
    : undefined;
  return (
    <>
      <Link
        className="admin-back-link"
        href={
          business
            ? `/admin/businesses/${encodeURIComponent(business.id)}/plan`
            : "/admin/plans"
        }
      >
        ← {business ? "Back to business plan" : "Back to plans"}
      </Link>
      <h1>
        {plan
          ? plan.name
          : business
            ? "New custom owner plan"
            : "New subscription plan"}
      </h1>
      {plan && (
        <p className="admin-muted">
          Revision {plan.revision}. Saving a template refreshes assigned
          business configurations while retaining their explicit overrides.
        </p>
      )}
      <PlanEditor
        key={
          plan
            ? `${plan.id}:${plan.revision}`
            : `new:${sourceId ?? business?.id ?? "blank"}`
        }
        plan={plan}
        initialPlan={!plan ? prefills : null}
        features={features}
        limits={limits}
        readOnly={!canEdit}
        assignBusiness={assignBusiness}
      />
    </>
  );
}
