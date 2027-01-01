import "dotenv/config";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { Client } from "pg";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const files = [
  ["terms", "01_Terms_and_Conditions.pdf"],
  ["privacy", "02_Privacy_Policy.pdf"],
  ["disclaimer", "03_Legal_Disclaimer.pdf"],
  ["refund", "04_Refund_and_Cancellation.pdf"],
  ["acceptable-use", "05_Acceptable_Use.pdf"],
  ["cookies", "06_Cookie_Policy.pdf"],
  ["dpa", "07_Data_Processing_Agreement.pdf"],
  ["data-retention", "08_Data_Retention_and_Deletion.pdf"],
  ["availability-ip", "09_Service_Availability_and_IP.pdf"],
];
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const archive = process.argv[2];
if (!archive || !process.env.DATABASE_URL) {
  throw new Error("Set DATABASE_URL and pass the legal documents ZIP path.");
}

async function readDraft(key, file) {
  const pdf = execFileSync("unzip", ["-p", archive, file], {
    maxBuffer: 2_000_000,
  });
  const loading = getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: true,
  });
  try {
    const doc = await loading.promise;
    let title = "";
    const paragraphs = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const items = (await page.getTextContent()).items;
      for (const item of items) {
        const text = item.str?.trim();
        if (!text || item.transform[5] < 50) continue;
        if (item.height > 20) title = text;
        else if (
          text === "LEKHAVAHI / LEGAL" ||
          text.startsWith("Review draft |")
        )
          continue;
        else if (item.height >= 12) paragraphs.push("## " + text);
        else if (paragraphs.at(-1)?.startsWith("## ")) paragraphs.push(text);
        else if (paragraphs.length)
          paragraphs[paragraphs.length - 1] += " " + text;
        else throw new Error("Missing heading in " + file);
      }
    }
    const content = paragraphs.join("\n\n");
    if (!title || content.length < 300)
      throw new Error("Incomplete document " + file);
    return { key, title, pdf, content };
  } finally {
    await loading.destroy();
  }
}

const drafts = [];
for (const file of files) drafts.push(await readDraft(...file));
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("BEGIN");
  const {
    rows: [target],
  } = await db.query("SELECT current_database() AS name");
  console.log(
    "Importing private drafts into",
    new URL(process.env.DATABASE_URL).hostname,
    target.name,
  );
  for (const { key, title, pdf, content } of drafts) {
    const sourceHash = hash(pdf);
    const result = await db.query(
      'INSERT INTO "LegalDocument" ("key","title","sourcePdf","sourceHash","updatedAt") VALUES ($1,$2,$3,$4,now()) ON CONFLICT ("key") DO NOTHING',
      [key, title, pdf, sourceHash],
    );
    if (!result.rowCount) {
      const existing = await db.query(
        'SELECT "sourceHash" FROM "LegalDocument" WHERE "key"=$1',
        [key],
      );
      if (existing.rows[0].sourceHash !== sourceHash)
        throw new Error(
          "Different source already exists for " +
            key +
            ". Review it in Admin.",
        );
      continue;
    }
    await db.query(
      'INSERT INTO "LegalDraft" ("documentKey","revision","content","contentHash") VALUES ($1,1,$2,$3)',
      [key, content, hash(content)],
    );
  }
  await db.query(
    'INSERT INTO "LegalProfile" ("id","operator","address","grievancePhone","market","plans","updatedAt") VALUES ($1,$2,$3,$4,$5,$6,now()) ON CONFLICT ("id") DO NOTHING',
    [
      "operator",
      process.env.LEGAL_OPERATOR_NAME ?? "",
      process.env.LEGAL_OPERATOR_ADDRESS ?? "",
      process.env.LEGAL_GRIEVANCE_PHONE ?? "",
      "India",
      "Free and paid",
    ],
  );
  await db.query("COMMIT");
  console.log(
    "Verified",
    drafts.length,
    "private draft sources. Existing edits preserved.",
  );
} catch (error) {
  await db.query("ROLLBACK");
  throw error;
} finally {
  await db.end();
}
