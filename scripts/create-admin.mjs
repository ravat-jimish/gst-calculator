import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Run this command in an interactive terminal.");
const jiti = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../", import.meta.url)) } });
const { getAdminAuth } = await jiti.import("../features/admin/auth.ts");
const { db } = await jiti.import("../lib/db.ts");
let hidden = false;
const output = new Writable({ write(chunk, _encoding, callback) { if (!hidden) process.stdout.write(chunk); callback(); } });
const terminal = createInterface({ input: process.stdin, output, terminal: true });
async function passwordPrompt(label) {
  process.stdout.write(label); hidden = true;
  try { return await terminal.question(""); }
  finally { hidden = false; process.stdout.write("\n"); }
}
try {
  const auth = getAdminAuth();
  if (await db.adminUser.count()) throw new Error("An administrator already exists. Use the admin portal to add accounts.");
  const name = (await terminal.question("Full name: ")).trim();
  const email = (await terminal.question("Verified email address: ")).trim().toLowerCase();
  const password = await passwordPrompt("Password (at least 12 characters): ");
  const confirm = await passwordPrompt("Confirm password: ");
  if (!name || !email || password.length < 12 || password.length > 128 || password !== confirm) throw new Error("Invalid details or passwords do not match.");
  await auth.api.createUser({ body: { name, email, password, role: "admin", data: { emailVerified: true } } });
  console.log("Administrator created. Sign in at /projects/gstledger/admin/login and set up two-factor authentication.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Administrator setup failed.");
  process.exitCode = 1;
} finally {
  terminal.close(); await db.$disconnect();
}
