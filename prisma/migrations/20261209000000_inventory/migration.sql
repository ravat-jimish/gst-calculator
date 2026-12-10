-- AlterTable
ALTER TABLE "CatalogItem" ADD COLUMN     "purchasePricePaise" BIGINT,
ADD COLUMN     "sellingPricePaise" BIGINT,
ADD COLUMN     "sku" TEXT,
ADD COLUMN     "targetMarginBps" INTEGER,
ADD COLUMN     "trackInventory" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "StockLevel" (
    "businessId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "reorderAtMilli" BIGINT NOT NULL,

    CONSTRAINT "StockLevel_pkey" PRIMARY KEY ("businessId","itemId")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "sequence" BIGSERIAL NOT NULL,
    "businessId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "lineId" INTEGER,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantityMilli" BIGINT NOT NULL,
    "valuePaise" BIGINT,
    "reason" TEXT NOT NULL,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_sequence_key" ON "StockMovement"("sequence");

-- CreateIndex
CREATE INDEX "StockMovement_businessId_itemId_sequence_idx" ON "StockMovement"("businessId", "itemId", "sequence");

-- CreateIndex
CREATE INDEX "StockMovement_businessId_invoiceId_idx" ON "StockMovement"("businessId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogItem_userId_sku_key" ON "CatalogItem"("userId", "sku");

-- AddForeignKey
ALTER TABLE "StockLevel" ADD CONSTRAINT "StockLevel_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLevel" ADD CONSTRAINT "StockLevel_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "CatalogItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "CatalogItem"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

