import { config, parse } from "dotenv";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

if (!process.stdin.isTTY || !process.stdout.isTTY)
  throw new Error("Run this command in an interactive terminal.");
const jiti = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../", import.meta.url)) },
});
let db;
let hidden = false;
const output = new Writable({
  write(chunk, _encoding, callback) {
    if (!hidden) process.stdout.write(chunk);
    callback();
  },
});
const terminal = createInterface({
  input: process.stdin,
  output,
  terminal: true,
});
async function hiddenPrompt(label) {
  process.stdout.write(label);
  hidden = true;
  try {
    return await terminal.question("");
  } finally {
    hidden = false;
    process.stdout.write("\n");
  }
}
async function selectDatabase() {
  const { values } = parseArgs({
    options: { prompt: { type: "boolean" }, "env-file": { type: "string" } },
  });
  const file = values["env-file"];
  if (values.prompt && file) throw new Error("Choose --prompt or --env-file.");
  if (file) {
    const settings = parse(readFileSync(file));
    // An explicit file must never fall back to the default development database.
    process.env.DATABASE_URL = settings.DATABASE_URL ?? "";
    process.env.BETTER_AUTH_URL = settings.BETTER_AUTH_URL ?? "";
    process.env.ADMIN_AUTH_SECRET = settings.ADMIN_AUTH_SECRET ?? "";
    process.env.BETTER_AUTH_SECRET = settings.BETTER_AUTH_SECRET ?? "";
  } else if (values.prompt) {
    process.env.DATABASE_URL = (
      await hiddenPrompt("PostgreSQL connection URL: ")
    ).trim();
    process.env.BETTER_AUTH_URL = (
      await terminal.question("App origin (e.g. https://example.com): ")
    ).trim();
  } else {
    config({ quiet: true });
  }
  const url = URL.parse(process.env.DATABASE_URL ?? "");
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    url.pathname.length < 2
  )
    throw new Error("Provide a PostgreSQL URL with a host and database name.");
  const origin = URL.parse(process.env.BETTER_AUTH_URL ?? "");
  if (
    !origin ||
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw new Error(
      "Provide BETTER_AUTH_URL as the app origin without a path.",
    );
  // This process only creates a credential. It never signs a session for the deployment.
  if (!process.env.ADMIN_AUTH_SECRET)
    process.env.ADMIN_AUTH_SECRET = randomBytes(32).toString("hex");
  return { url, origin: origin.origin };
}
try {
  const { url, origin } = await selectDatabase();
  const { getAdminAuth } = await jiti.import("../features/admin/auth.ts");
  ({ db } = await jiti.import("../lib/db.ts"));
  const auth = getAdminAuth();
  const [target] =
    await db.$queryRaw`SELECT current_database() AS name, current_schema() AS schema`;
  const destination =
    url.hostname +
    ":" +
    (url.port || "5432") +
    "/" +
    target.name +
    "/" +
    target.schema;
  console.log("Database", destination);
  console.log("Admin login", origin + "/projects/gstledger/admin/login");
  if (await db.adminUser.count())
    throw new Error(
      "An administrator already exists. Use the admin portal to add accounts.",
    );
  const name = (await terminal.question("Full name: ")).trim();
  const email = (await terminal.question("Verified email address: "))
    .trim()
    .toLowerCase();
  const password = await hiddenPrompt("Password (at least 12 characters): ");
  const confirm = await hiddenPrompt("Confirm password: ");
  if (
    !name ||
    !email ||
    password.length < 12 ||
    password.length > 128 ||
    password !== confirm
  )
    throw new Error("Invalid details or passwords do not match.");
  const answer = await terminal.question(
    "Create the first Super Admin? Type " + destination + " to confirm: ",
  );
  if (answer !== destination) {
    console.log("Cancelled. No administrator created.");
    process.exitCode = 1;
  } else {
    if (await db.adminUser.count())
      throw new Error(
        "An administrator already exists. Use the admin portal to add accounts.",
      );
    await auth.api.createUser({
      body: {
        name,
        email,
        password,
        role: "admin",
        data: { emailVerified: true },
      },
    });
    console.log(
      "Administrator created. Sign in at " +
        origin +
        "/projects/gstledger/admin/login and set up two-factor authentication.",
    );
  }
} catch (error) {
  const message =
    error instanceof Error ? error.message : "Administrator setup failed.";
  console.error(
    message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[database URL hidden]"),
  );
  process.exitCode = 1;
} finally {
  terminal.close();
  await db?.$disconnect();
}
