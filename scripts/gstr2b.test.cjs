const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const Module = require("node:module");
const { resolve } = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

// Load the app's TypeScript modules with its root alias in the standalone test process.
const root = resolve(__dirname, "..");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (name, ...options) {
  return resolveFilename.call(this, name.startsWith("@/") ? resolve(root, name.slice(2)) : name, ...options);
};
require.extensions[".ts"] = (module, file) => {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, file);
};

const { parseGstr2b } = require("../features/gst-ledger/reconciliation/statement.ts");
const { bookPurchases, reconcileGstr2b } = require("../features/gst-ledger/reconciliation/reconcile.ts");

const gstin = "24ABCDE1234F1Z5";
const supplier = "27ABCDE1234F1Z7";
const regularInvoice = {
  inum: "SUP/001", dt: "13-12-2026", typ: "R", rev: "N", itcavl: "Y", val: 295,
  items: [{ txval: 250, cgst: 22.5, sgst: "22.50" }],
};
function payload(invoices = [regularInvoice], other = {}, period = "122026") {
  return { data: { gstin, rtnprd: period, docdata: { b2b: [{ ctin: supplier, trdnm: "Fixture supplier", inv: invoices }], ...other } } };
}
const amounts = { taxable: "25000", igst: "0", cgst: "2250", sgst: "2250", cess: "0" };
const purchase = {
  id: "book", recordId: "record", gstin: supplier, supplier: "Fixture supplier",
  number: "sup/001", date: "2026-12-13", amounts, reverseCharge: false, claimCredit: true,
};

test("reads the GSTR-2B download envelope and preserves exact head-wise paise", () => {
  const result = parseGstr2b(payload([{ ...regularInvoice, items: [
    { txval: 150, cgst: "13.53", sgst: 13.53 }, { txval: "100.10", cgst: 9.01, sgst: "9.01", cess: "0.01" },
  ] }], { cdnr: [{ ctin: supplier, nt: [] }], impg: [] }));
  assert.equal(result.period, "2026-12");
  assert.equal(result.gstin, gstin);
  assert.deepEqual(result.otherTables, ["CDNR"]);
  assert.deepEqual(result.invoices[0].amounts, { taxable: "25010", igst: "0", cgst: "2254", sgst: "2254", cess: "1" });
  assert.equal(result.invoices[0].date, "2026-12-13");
  assert.equal(result.invoices[0].total, "29500");
});

test("handles flat totals, nested lines, and a genuinely empty statement", () => {
  const { items, ...invoice } = regularInvoice;
  assert.deepEqual(parseGstr2b(payload([{ ...invoice, ...items[0] }]).data).invoices[0].amounts, amounts);
  assert.deepEqual(parseGstr2b(payload([{ ...invoice, itms: [{ itm_det: items[0] }] }])).invoices[0].amounts, amounts);
  assert.deepEqual(parseGstr2b(payload([], { b2b: [] })).invoices, []);
});

test("rejects incomplete statements, malformed dates and inconsistent money", () => {
  assert.throws(() => parseGstr2b({ gstin, rtnprd: "122026", summary: {} }), /document details/);
  assert.throws(() => parseGstr2b(payload([regularInvoice], {}, "132026")), /return period/);
  assert.throws(() => parseGstr2b(payload([{ ...regularInvoice, dt: "31-11-2026" }])), /invalid number or date/);
  assert.throws(() => parseGstr2b(payload([{ ...regularInvoice, items: [{ txval: "250.001" }] }])), /Invalid tax amount/);
  assert.throws(() => parseGstr2b(payload([{ ...regularInvoice, cgst: 99 }])), /disagree/);
  assert.throws(() => parseGstr2b(payload(Array(12_001).fill(regularInvoice))), /exceeds 12,000/);
});

test("matches across periods for late reporting and limits unmatched books to the selected month", () => {
  const late = { ...purchase, id: "late", date: "2026-10-13" };
  const current = { ...purchase, id: "current", number: "other" };
  const historical = { ...late, id: "historic", number: "historic" };
  const previousYear = { ...purchase, id: "previous-year", date: "2026-03-13" };
  const rows = reconcileGstr2b(parseGstr2b(payload([{ ...regularInvoice, dt: "13-10-2026", itcavl: "N", rsn: "P" }])),
    [current, late, historical, previousYear]);
  assert.deepEqual(rows.map((row) => [row.status, row.book?.id]), [["matched", "late"], ["booksOnly", "current"]]);
  assert.equal(rows[0].portal.itc, "unavailable");
  assert.equal(rows[0].portal.reason, "P");
  assert.equal(rows[0].book.claimCredit, true);
});

test("compares date, taxable value, individual tax heads and invoice total", () => {
  const portal = { ...regularInvoice, dt: "14-12-2026", val: 296, items: [{ txval: 249.99, cgst: 22.51, sgst: 22.49 }] };
  const [row] = reconcileGstr2b(parseGstr2b(payload([portal])), [purchase]);
  assert.equal(row.status, "difference");
  assert.deepEqual(row.notes, ["Invoice date", "Taxable value", "CGST", "SGST / UTGST", "Invoice total"]);
});

test("keeps duplicates, missing GSTIN, reverse charge, and cess out of matched results", () => {
  const statement = parseGstr2b(payload([regularInvoice, regularInvoice]));
  assert.deepEqual(reconcileGstr2b(statement, [purchase]).map((row) => row.status), ["review", "review", "review"]);
  assert.deepEqual(reconcileGstr2b(parseGstr2b(payload()), [purchase, { ...purchase, id: "second" }]).map((row) => row.status),
    ["review", "review", "review"]);
  const [portal, book] = reconcileGstr2b(parseGstr2b(payload()), [{ ...purchase, gstin: "" }]);
  assert.equal(portal.status, "portalOnly");
  assert.equal(book.status, "review");
  for (const override of [{ rev: "Y" }, { rev: undefined }, { typ: "SEZ" }, { items: [{ txval: 250, cess: 1 }] }]) {
    assert.equal(reconcileGstr2b(parseGstr2b(payload([{ ...regularInvoice, ...override }])), [purchase])[0].status, "review");
  }
});

test("combines posted purchases without duplicating linked invoices or including drafts, foreign currency or other businesses", () => {
  const draft = {
    type: "PURCHASE", client: { gstin: supplier, name: "Fixture" }, number: "B-001", date: "2026-12-13",
    lines: [{ quantity: "2", price: "125", rate: "18" }], postedToGst: true, claimCredit: true,
  };
  const record = { id: "built", businessId: "a", status: "saved", draft };
  const entry = { id: "old", businessId: "a", type: "PURCHASE", invoice: "L-001", date: new Date("2026-12-13"),
    taxablePaise: 25000n, inclusivePaise: 29500n, rateBps: 1800, interstate: false, claimCredit: true };
  const rows = bookPurchases("a", [record,
    { ...record, id: "linked", ledgerSource: { entryId: entry.id }, draft: { ...draft, postedToGst: false } },
    { ...record, id: "draft", status: "draft" }, { ...record, id: "other-business", businessId: "b" },
    { ...record, id: "foreign", draft: { ...draft, format: { currency: "EUR" } } },
    { ...record, id: "unposted", draft: { ...draft, postedToGst: false } },
    { ...record, id: "sale", draft: { ...draft, type: "SALE" } },
  ], [entry, { ...entry, id: "sale-entry", type: "SALE" }, { ...entry, id: "b", businessId: "b" }]);
  assert.deepEqual(rows.map(({ recordId, gstin, amounts: result }) => [recordId, gstin, result]),
    [["built", supplier, amounts], ["linked", supplier, amounts]]);
});
