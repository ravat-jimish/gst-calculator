ALTER TABLE "User" ADD COLUMN "phoneNumber" TEXT, ADD COLUMN "phoneNumberVerified" BOOLEAN;
CREATE UNIQUE INDEX "User_phoneNumber_key" ON "User"("phoneNumber");
