CREATE TABLE "Gstr2bImport" (
    "businessId" TEXT NOT NULL,
    "gstin" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "statement" JSONB NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Gstr2bImport_pkey" PRIMARY KEY ("businessId", "gstin", "period"),
    CONSTRAINT "Gstr2bImport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
