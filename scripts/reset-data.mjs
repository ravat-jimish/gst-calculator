import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { Client } from "pg";

// Physical PostgreSQL table names. Prisma maps TradingParty to Customer.
const clear = [
  "User", "Session", "Account", "Verification", "LegalAcceptance",
  "Business", "BusinessMember", "BusinessRole", "BusinessTeamAudit",
  "BillingAccount", "BusinessEntitlement", "BusinessUsageCounter", "PlanUpgradeRequest",
  "Customer", "CatalogItem", "StockLevel", "StockMovement",
  "Entry", "OpeningCredit", "Gstr2bImport", "BuiltInvoice",
  "PaymentReceipt", "PaymentAllocation", "PaymentAccount", "AccountEntry",
  "AccountTransfer",
  "AdminUser", "AdminSession", "AdminAccount", "AdminVerification",
  "AdminTwoFactor", "AdminAuditLog", "AdminRateLimit",
];

const preserve = [
  "LegalProfile", "LegalDocument", "LegalDraft", "LegalRelease",
  "AdminFeature", "AdminRoleDefinition", "AdminRoleGrant",
  "BusinessFeature", "BusinessPermission", "BusinessLimitDefinition",
  "SubscriptionPlan", "PlanPermission", "PlanLimit", "_prisma_migrations",
];

const args = process.argv.slice(2);
const apply = args.length === 1 && args[0] === "--apply";
if (args.length && !apply) throw new Error("Usage: node scripts/reset-data.mjs [--apply]");
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL or use the project's .env file.");

const url = new URL(process.env.DATABASE_URL);
const schema = url.searchParams.get("schema") || "public";
const quote = name => '"' + name.replaceAll('"', '""') + '"';
const table = name => quote(schema) + "." + quote(name);
const db = new Client({ connectionString: url.href, connectionTimeoutMillis: 10000 });

async function counts() {
  const results = {};
  for (const name of [...clear, ...preserve]) {
    const { rows } = await db.query('SELECT count(*) AS total FROM ' + table(name));
    results[name] = rows[0].total;
  }
  return results;
}

async function reset() {
  await db.connect();
  const { rows: [target] } = await db.query("SELECT current_database() AS name");
  const destination = url.hostname + ":" + (url.port || "5432") + "/" + target.name + "/" + schema;
  console.log("Database", destination);

  const { rows } = await db.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = $1", [schema],
  );
  const actual = new Set(rows.map(row => row.tablename));
  const known = new Set([...clear, ...preserve]);
  const missing = [...known].filter(name => !actual.has(name));
  const unknown = [...actual].filter(name => !known.has(name));
  if (missing.length || unknown.length) {
    throw new Error("Schema differs from the reviewed table list. Missing: " +
      missing.join(", ") + "; unclassified: " + unknown.join(", "));
  }
  const before = await counts();
  console.table([...known].map(name => ({
    table: name, rows: before[name], action: clear.includes(name) ? "Clear" : "Keep",
  })));
  const attachments = await db.query(
    'SELECT count(*) AS total FROM ' + table("Entry") + ' WHERE "invoiceDocument" IS NOT NULL',
  );
  console.log("Invoice attachment references:", attachments.rows[0].total, "(Cloudinary files stay in storage)");
  if (!apply) {
    console.log("Preview only. Run with --apply to request an interactive reset.");
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Use an interactive terminal for --apply.");
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const confirmation = "RESET " + destination;
  try {
    const answer = await terminal.question("Permanently clear all users, businesses and admins? Type " + confirmation + " to proceed: ");
    if (answer !== confirmation) {
      console.log("Cancelled. No data changed.");
      return;
    }
  } finally {
    terminal.close();
  }

  await db.query("BEGIN");
  try {
    await db.query("SET LOCAL lock_timeout = '5s'");
    const tables = clear.map(table).join(", ");
    await db.query("LOCK TABLE " + tables + " IN ACCESS EXCLUSIVE MODE");
    const current = await counts();
    if (clear.some(name => current[name] !== before[name]))
      throw new Error("Data changed since the preview. Run the script again.");
    await db.query("TRUNCATE TABLE " + tables + " RESTART IDENTITY RESTRICT");
    const after = await counts();
    if (clear.some(name => after[name] !== "0") || preserve.some(name => after[name] !== current[name]))
      throw new Error("Verification failed. The reset was rolled back.");
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
  console.log("Reset complete. Run npm run admin:create to provision the first administrator.");
}

try {
  await reset();
} catch (error) {
  console.error("Reset stopped:", error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
