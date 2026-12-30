"use server";

import { accessFor, permits } from "@/features/business-team/access";
import { itemInBusiness } from "@/features/business-team/master-scope";
import { headers } from "next/headers";
import { Prisma } from "@/generated/prisma/client";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";
import {
  invoiceDecimal,
  invoiceQuantity,
} from "@/features/invoices/domain/invoice";
import { roundRatio, stockBalance, stockIssueCost } from "./stock-calculations";
import type { LedgerChange } from "@/lib/ledger-data";
import { todayInIndia, validDate } from "@/lib/period";

export async function saveStock(
  businessId: string,
  itemId: string,
  form: FormData,
): Promise<string | Extract<LedgerChange, { kind: "stock" }>> {
  const session = await getCustomerSession({ headers: await headers() });
  if (
    !session ||
    typeof businessId !== "string" ||
    !businessId ||
    typeof itemId !== "string" ||
    !itemId
  )
    return "Choose a business and an item.";
  const userId = session.user.id;
  const operation = String(form.get("operation") ?? "");
  const id = String(form.get("requestId") ?? "");
  const date = String(form.get("date") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  const quantityInput = String(form.get("quantity") ?? "");
  const quantityInputValid = /^\d{1,9}(?:\.\d{1,3})?$/.test(quantityInput);
  const quantity = invoiceQuantity(quantityInput);
  const unitCostText = String(form.get("unitCost") ?? "");
  const unitCost = invoiceDecimal(unitCostText);
  if (
    ![
      "Opening",
      "Count",
      "Return in",
      "Return out",
      "Damage",
      "Threshold",
    ].includes(operation) ||
    !quantityInputValid
  )
    return "Enter a valid quantity and stock action.";
  if (
    operation !== "Threshold" &&
    (!validDate(date) ||
      date > todayInIndia() ||
      !reason ||
      reason.length > 180 ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
      (unitCostText && unitCost === null))
  ) {
    return "Enter a valid stock date, unit cost, and reason.";
  }

  try {
    return await db.$transaction(
      async (tx) => {
        const context = await accessFor(businessId, userId, tx);
        const permission = {
          Opening: "opening.create",
          Count: "adjust",
          "Return in": "return_in",
          "Return out": "return_out",
          Damage: "damage.create",
          Threshold: "threshold.edit",
        }[operation];
        if (
          !context ||
          !permits(context.access, "inventory.stock." + permission) ||
          (!context.access.owner &&
            !(await itemInBusiness(tx, businessId, itemId)))
        )
          return "You cannot perform this stock action.";
        if (
          form.get("allowNegative") === "on" &&
          !permits(context.access, "inventory.stock.negative.allow")
        )
          return "Negative stock requires permission.";
        const business = context.business;
        const item = await tx.catalogItem.findUnique({
          where: {
            id: itemId,
            userId: business.ownerId,
            trackInventory: true,
            OR: [{ teamBusinessId: businessId }, { teamBusinessId: null }],
          },
          select: { id: true },
        });
        if (!business || !item)
          return "This business or tracked item is unavailable.";
        if (operation === "Threshold") {
          const level = await tx.stockLevel.upsert({
            where: { businessId_itemId: { businessId, itemId } },
            create: { businessId, itemId, reorderAtMilli: quantity },
            update: { reorderAtMilli: quantity },
          });
          return { kind: "stock", movements: [], level };
        }
        const previous = await tx.stockMovement.findUnique({ where: { id } });
        if (previous)
          return previous.businessId === businessId &&
            previous.itemId === itemId &&
            previous.kind === operation
            ? { kind: "stock", movements: [previous] }
            : "This operation is unavailable.";
        const movements = await tx.stockMovement.findMany({
          where: { businessId, itemId },
        });
        const balance = stockBalance(movements, itemId);
        const opening = movements.find((row) => row.kind === "Opening");
        if (operation === "Opening" && movements.length)
          return "Use a stock count after the first movement.";
        if (opening && date < opening.date)
          return "Choose a date on or after the opening balance.";
        const quantityMilli =
          operation === "Count"
            ? quantity - balance.quantity
            : operation === "Return out" || operation === "Damage"
              ? -quantity
              : quantity;
        if (!quantityMilli && operation !== "Opening")
          return "This change does not affect stock.";
        if (
          quantityMilli < 0n &&
          balance.quantity + quantityMilli < 0n &&
          form.get("allowNegative") !== "on"
        ) {
          return "Confirm negative stock to continue.";
        }
        if (operation === "Opening" && quantityMilli > 0n && unitCost === null)
          return "Enter an opening unit cost.";
        const cost =
          quantityMilli > 0n
            ? unitCost === null
              ? null
              : roundRatio(quantityMilli * unitCost, 1000n)
            : quantityMilli < 0n
              ? stockIssueCost(balance, -quantityMilli)
              : 0n;
        const movement = await tx.stockMovement.create({
          data: {
            id,
            businessId,
            itemId,
            date,
            kind: operation,
            quantityMilli,
            valuePaise: quantityMilli < 0n && cost !== null ? -cost : cost,
            reason,
          },
        });
        return { kind: "stock", movements: [movement] };
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      return "Stock changed while saving. Refresh and try again.";
    return "Could not save this stock change.";
  }
}
