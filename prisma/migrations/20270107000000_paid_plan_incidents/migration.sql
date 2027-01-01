ALTER TABLE "BillingAccount"
ADD COLUMN "renewalAt" DATE;

CREATE TABLE "BillingPayment" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "planName" TEXT NOT NULL,
    "billingInterval" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "upiReference" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidThrough" DATE,
    "recordedById" TEXT NOT NULL,

    CONSTRAINT "BillingPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BillingPayment_upiReference_key"
ON "BillingPayment"("upiReference");

CREATE INDEX "BillingPayment_ownerId_paidAt_idx"
ON "BillingPayment"("ownerId", "paidAt");

ALTER TABLE "BillingPayment"
ADD CONSTRAINT "BillingPayment_ownerId_fkey"
FOREIGN KEY ("ownerId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BillingPayment"
ADD CONSTRAINT "BillingPayment_planId_fkey"
FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "BillingRefund" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "refundReference" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingRefund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BillingRefund_refundReference_key"
ON "BillingRefund"("refundReference");

CREATE INDEX "BillingRefund_paymentId_createdAt_idx"
ON "BillingRefund"("paymentId", "createdAt");

ALTER TABLE "BillingRefund"
ADD CONSTRAINT "BillingRefund_paymentId_fkey"
FOREIGN KEY ("paymentId") REFERENCES "BillingPayment"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "SecurityIncident" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "reportedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "SecurityIncident_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SecurityIncidentNotice" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "userId" TEXT,
    "recipientEmail" TEXT NOT NULL,
    "businessNames" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    "emailAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "emailNextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emailClaimedAt" TIMESTAMP(3),
    "emailSentAt" TIMESTAMP(3),

    CONSTRAINT "SecurityIncidentNotice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SecurityIncidentNotice_incidentId_userId_key"
ON "SecurityIncidentNotice"("incidentId", "userId");

CREATE INDEX "SecurityIncidentNotice_userId_readAt_createdAt_idx"
ON "SecurityIncidentNotice"("userId", "readAt", "createdAt");

CREATE INDEX "SecurityIncidentNotice_emailSentAt_emailNextAttemptAt_idx"
ON "SecurityIncidentNotice"("emailSentAt", "emailNextAttemptAt");

ALTER TABLE "SecurityIncidentNotice"
ADD CONSTRAINT "SecurityIncidentNotice_incidentId_fkey"
FOREIGN KEY ("incidentId") REFERENCES "SecurityIncident"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SecurityIncidentNotice"
ADD CONSTRAINT "SecurityIncidentNotice_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
