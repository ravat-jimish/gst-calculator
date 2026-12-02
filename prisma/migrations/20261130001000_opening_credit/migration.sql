CREATE TABLE "OpeningCredit" (
    "businessId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "igst" BIGINT NOT NULL,
    "cgst" BIGINT NOT NULL,
    "state" BIGINT NOT NULL,

    CONSTRAINT "OpeningCredit_pkey" PRIMARY KEY ("businessId","month")
);

ALTER TABLE "OpeningCredit" ADD CONSTRAINT "OpeningCredit_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
