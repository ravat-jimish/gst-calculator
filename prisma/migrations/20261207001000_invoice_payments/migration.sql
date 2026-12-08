-- CreateTable
CREATE TABLE "BuiltInvoice" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "document" JSONB NOT NULL,
    "template" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "finalNumber" TEXT,
    "totalMinor" BIGINT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuiltInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReceipt" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "receivedOn" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "receiptId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("receiptId","invoiceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "BuiltInvoice_businessId_finalNumber_key" ON "BuiltInvoice"("businessId", "finalNumber");

-- CreateIndex
CREATE INDEX "PaymentReceipt_businessId_receivedOn_idx" ON "PaymentReceipt"("businessId", "receivedOn");

-- CreateIndex
CREATE INDEX "PaymentAllocation_invoiceId_idx" ON "PaymentAllocation"("invoiceId");

-- AddForeignKey
ALTER TABLE "BuiltInvoice" ADD CONSTRAINT "BuiltInvoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReceipt" ADD CONSTRAINT "PaymentReceipt_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "PaymentReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "BuiltInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

