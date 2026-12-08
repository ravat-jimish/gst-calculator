-- CreateEnum
CREATE TYPE "TradingPartyKind" AS ENUM ('CUSTOMER', 'SUPPLIER');

-- DropIndex
DROP INDEX "Customer_userId_name_idx";

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "kind" "TradingPartyKind" NOT NULL DEFAULT 'CUSTOMER';

-- CreateIndex
CREATE INDEX "Customer_userId_kind_name_idx" ON "Customer"("userId", "kind", "name");

