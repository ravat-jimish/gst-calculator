-- AlterTable
ALTER TABLE "BuiltInvoice" ADD COLUMN     "entryId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "BuiltInvoice_entryId_key" ON "BuiltInvoice"("entryId");

-- AddForeignKey
ALTER TABLE "BuiltInvoice" ADD CONSTRAINT "BuiltInvoice_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "Entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

