"use server";

import { applyInvitation, invitationsFor } from "./invitations";
import { sendInvitationEmail } from "./invitation-email";
import { invitationExpiresAt, isInvitationExpired } from "./invitation-policy";
import { headers } from "next/headers";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { accessFor, permits } from "./access";

export async function loadTeam(businessId: string) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return null;
  const context = await accessFor(businessId, session.user.id);
  if (!context) return null;
  const { access, business } = context;
  const [roles, members, features, audit, owner] = await Promise.all([
    permits(access, "business.roles.view") ||
    permits(access, "business.roles.assign")
      ? db.businessRole.findMany({
          where: { businessId },
          orderBy: { name: "asc" },
        })
      : [],
    permits(access, "business.users.view")
      ? db.businessMember.findMany({
          where: {
            businessId,
            status: { not: "EXPIRED" },
            OR: [
              { status: { not: "INVITED" } },
              { status: "INVITED", expiresAt: { gt: new Date() } },
            ],
          },
          select: {
            id: true,
            userId: true,
            email: true,
            status: true,
            roleId: true,
            role: { select: { name: true } },
            user: { select: { name: true } },
          },
          orderBy: { createdAt: "asc" },
        })
      : [],
    permits(access, "business.roles.view")
      ? db.businessFeature.findMany({
          include: {
            permissions: {
              where: { planned: false },
              orderBy: { label: "asc" },
            },
          },
          orderBy: [{ section: "asc" }, { label: "asc" }],
        })
      : [],
    permits(access, "business.audit.view")
      ? db.businessTeamAudit.findMany({
          where: { businessId },
          orderBy: { createdAt: "desc" },
          take: 50,
        })
      : [],
    permits(access, "business.users.view")
      ? db.user.findUniqueOrThrow({
          where: { id: business.ownerId },
          select: { name: true, email: true },
        })
      : null,
  ]);
  return {
    access,
    roles,
    members: members.map(({ userId, ...row }) => ({
      ...row,
      self: userId === session.user.id,
    })),
    features,
    audit,
    owner,
  };
}

export async function loadInvitations() {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session?.user.emailVerified) return [];
  return invitationsFor(session.user);
}

export async function respondInvitation(id: string, accept: boolean) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session?.user.emailVerified)
    return "Verify your email before accepting an invitation.";
  try {
    return await db.$transaction(
      async (tx) => {
        return applyInvitation(tx, session.user, id, accept);
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "The invitation changed. Refresh and try again.";
  }
}

export async function updateTeam(
  businessId: string,
  form: FormData,
): Promise<string | null | { notification: string }> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return "Sign in again.";
  const action = String(form.get("action") ?? "");
  const keys: Record<string, string> = {
    createRole: "business.roles.create",
    editRole: "business.roles.edit",
    deleteRole: "business.roles.delete",
    editMember: "business.users.edit",
    invite: "business.users.invite",
    resendInvite: "business.users.invite",
    assign: "business.roles.assign",
    suspend: "business.users.suspend",
    resume: "business.users.suspend",
    remove: "business.users.remove",
  };
  if (!Object.hasOwn(keys, action)) return "Invalid team action.";
  try {
    const result = await db.$transaction(
      async (tx) => {
        const context = await accessFor(businessId, session.user.id, tx);
        if (!context || !permits(context.access, keys[action]))
          return "You do not have permission for this action.";
        const { access, business } = context;
        const id = String(form.get("id") ?? "");
        const roleId = String(form.get("roleId") ?? "");
        const mayManage = (permissions: string[]) =>
          access.owner || permissions.every((key) => permits(access, key));
        const checkSeat = async () => {
          const limit = access.limits.employees;
          return (
            limit == null ||
            1 +
              (await tx.businessMember.count({
                where: {
                  businessId,
                  OR: [
                    { status: "ACTIVE" },
                    { status: "INVITED", expiresAt: { gt: new Date() } },
                  ],
                },
              })) <
              limit
          );
        };
        let detail = "";
        let invitation: {
          id: string;
          email: string;
          business: string;
          role: string;
          expiresAt: Date;
        } | null = null;
        if (
          action === "createRole" ||
          action === "editRole" ||
          action === "deleteRole"
        ) {
          const existing =
            action === "createRole"
              ? null
              : await tx.businessRole.findFirst({ where: { id, businessId } });
          if (
            action !== "createRole" &&
            (!existing || !mayManage(existing.permissionKeys))
          )
            return "Role unavailable.";
          if (action === "deleteRole") {
            if (
              await tx.businessMember.count({
                where: {
                  businessId,
                  roleId: id,
                  OR: [
                    { status: { notIn: ["INVITED", "EXPIRED"] } },
                    { status: "INVITED", expiresAt: { gt: new Date() } },
                  ],
                },
              })
            )
              return "Reassign the members using this role first.";
            await tx.businessRole.delete({ where: { id } });
            detail = existing!.name;
          } else {
            const name = String(form.get("name") ?? "").trim();
            const permissionKeys = [
              ...new Set(form.getAll("permissions").map(String)),
            ].sort();
            const grantable = (key: string) =>
              access.permissions === null || access.permissions.includes(key);
            if (!name || name.length > 80 || name.toLowerCase() === "owner")
              return "Enter a role name other than Owner.";
            const catalogue = await tx.businessPermission.findMany({
              where: { key: { in: permissionKeys }, planned: false },
              select: { key: true },
            });
            if (
              catalogue.length !== permissionKeys.length ||
              !permissionKeys.every(grantable)
            )
              return "Choose permissions included in your access and plan.";
            if (existing) {
              // Preserve dormant grants when a plan temporarily hides permissions from the editor.
              const retained = existing.permissionKeys.filter(
                (key) => !grantable(key),
              );
              await tx.businessRole.update({
                where: { id },
                data: {
                  name,
                  permissionKeys: [...permissionKeys, ...retained].sort(),
                },
              });
            } else
              await tx.businessRole.create({
                data: { businessId, name, permissionKeys },
              });
            detail = name;
          }
        } else if (action === "invite") {
          if (!permits(access, "business.roles.assign"))
            return "You cannot assign roles.";
          const email = String(form.get("email") ?? "")
            .trim()
            .toLowerCase();
          const owner = await tx.user.findUniqueOrThrow({
            where: { id: business.ownerId },
            select: { email: true },
          });
          const role = await tx.businessRole.findFirst({
            where: { id: roleId, businessId },
          });
          if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            email.length > 254 ||
            email === owner.email.toLowerCase() ||
            !role ||
            !mayManage(role.permissionKeys)
          )
            return "Enter a valid email and role.";
          if (!(await checkSeat()))
            return "Your plan has reached its business member limit (including the owner and pending invitations).";
          const expiresAt = invitationExpiresAt();
          const existingMember = await tx.businessMember.findUnique({
            where: { businessId_email: { businessId, email } },
            select: { id: true, status: true, expiresAt: true },
          });
          let invitationId: string;
          if (
            existingMember &&
            (existingMember.status === "EXPIRED" ||
              (existingMember.status === "INVITED" &&
                isInvitationExpired(existingMember.expiresAt)))
          ) {
            const refreshed = await tx.businessMember.update({
              where: { id: existingMember.id },
              data: { roleId, status: "INVITED", expiresAt, userId: null },
              select: { id: true },
            });
            invitationId = refreshed.id;
          } else if (existingMember) {
            return "A member or invitation with this email already exists.";
          } else {
            const created = await tx.businessMember.create({
              data: { businessId, email, roleId, expiresAt },
              select: { id: true },
            });
            invitationId = created.id;
          }
          invitation = {
            id: invitationId,
            email,
            business: business.name,
            role: role.name,
            expiresAt,
          };
          detail = email;
        } else {
          const member = await tx.businessMember.findFirst({
            where: { id, businessId },
            include: { role: true },
          });
          if (
            !member ||
            member.userId === session.user.id ||
            !mayManage(member.role.permissionKeys)
          )
            return "Member unavailable.";
          detail = member.email;
          if (action === "resendInvite") {
            if (
              !permits(access, "business.roles.assign") ||
              member.status !== "INVITED" ||
              member.userId
            )
              return "Only pending invitations can be resent.";
            const recent = await tx.businessTeamAudit.findFirst({
              where: {
                businessId,
                detail: member.email,
                action: { in: ["invite", "resendInvite"] },
                createdAt: { gte: new Date(Date.now() - 60_000) },
              },
              select: { id: true },
            });
            if (recent)
              return "Wait a minute before resending this invitation.";
            const expiresAt = invitationExpiresAt();
            await tx.businessMember.update({
              where: { id: member.id },
              data: { expiresAt },
            });
            invitation = {
              id: member.id,
              email: member.email,
              business: business.name,
              role: member.role.name,
              expiresAt,
            };
          } else if (action === "assign") {
            const role = await tx.businessRole.findFirst({
              where: { id: roleId, businessId },
            });
            if (!role || !mayManage(role.permissionKeys))
              return "Role unavailable.";
            await tx.businessMember.update({ where: { id }, data: { roleId } });
          } else if (action === "editMember") {
            const email = String(form.get("email") ?? "")
              .trim()
              .toLowerCase();
            const owner = await tx.user.findUniqueOrThrow({
              where: { id: business.ownerId },
              select: { email: true },
            });
            if (
              member.userId ||
              member.status !== "INVITED" ||
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
              email.length > 254 ||
              email === owner.email.toLowerCase()
            )
              return "Only pending invitation emails can be changed.";
            const changedEmail = email !== member.email;
            const expiresAt = changedEmail
              ? invitationExpiresAt()
              : member.expiresAt;
            await tx.businessMember.update({
              where: { id },
              data: { email, ...(changedEmail ? { expiresAt } : {}) },
            });
            if (changedEmail && expiresAt)
              invitation = {
                id: member.id,
                email,
                business: business.name,
                role: member.role.name,
                expiresAt,
              };
            detail += " → " + email;
          } else if (action === "remove")
            await tx.businessMember.delete({ where: { id } });
          else if (action === "suspend")
            await tx.businessMember.update({
              where: { id },
              data: { status: "SUSPENDED" },
            });
          else {
            if (member.status !== "SUSPENDED")
              return "This member is not suspended.";
            if (!(await checkSeat()))
              return "Your plan has reached its business member limit.";
            await tx.businessMember.update({
              where: { id },
              data: { status: member.userId ? "ACTIVE" : "INVITED" },
            });
          }
        }
        await tx.businessTeamAudit.create({
          data: { businessId, actorId: session.user.id, action, detail },
        });
        return invitation;
      },
      { isolationLevel: "Serializable" },
    );
    if (!result || typeof result === "string") return result;
    const sent = await sendInvitationEmail(
      result.id,
      result.email,
      result.business,
      result.role,
      result.expiresAt,
    );
    return {
      notification: sent
        ? "Invitation email sent to " + result.email + "."
        : "The invitation is saved, but the email could not be sent. Use Resend email under Manage.",
    };
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    )
      return "This role or email already exists in this business.";
    return "Could not save the team change. Refresh and try again.";
  }
}
