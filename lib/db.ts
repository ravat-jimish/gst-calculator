import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const globalDb = globalThis as typeof globalThis & {
  gstDbCache?: { client: PrismaClient; constructor: typeof PrismaClient };
};
const cached = globalDb.gstDbCache;

// Hot reload can load a newly generated client while the global cache still holds the old model.
export const db =
  cached?.constructor === PrismaClient
    ? cached.client
    : new PrismaClient({
        adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
      });

if (process.env.NODE_ENV !== "production") {
  globalDb.gstDbCache = { client: db, constructor: PrismaClient };
}
