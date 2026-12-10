ALTER TABLE "CatalogItem" ADD COLUMN "barcode" TEXT, ADD COLUMN "barcodeFormat" TEXT;
CREATE UNIQUE INDEX "CatalogItem_userId_barcode_key" ON "CatalogItem"("userId", "barcode");
