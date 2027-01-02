const test = require("node:test");
const assert = require("node:assert/strict");
const { createJiti } = require("jiti");
const jiti = createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "..") },
});
const { accountLedger, money } = jiti("../features/payments/accounts/model.ts");
const { parseDetails, missingDetails, upiPaymentUri } = jiti(
  "../features/payments/accounts/details.ts",
);
const { readAccountBooks, validatePaymentAccount } = jiti(
  "../features/payments/accounts/store.ts",
);
const { standaloneActivity } = jiti(
  "../features/reports/activity/activity-data.ts",
);

test("the business default applies only to new sales invoices without an explicit choice", () => {
  const { invoiceDefaults } = jiti("../features/invoices/domain/invoice.ts");
  const { parseInvoicePreferences, invoiceFooterAccountId } = jiti(
    "../features/invoices/configuration/invoice-preferences.ts",
  );
  const preferences = parseInvoicePreferences({
    ...invoiceDefaults,
    defaultPaymentAccountId: "upi",
    bankDetails: { account: "00123" },
  });
  const sale = { type: "SALE" };
  assert.equal(invoiceFooterAccountId(sale, preferences, true), "upi");
  assert.equal(invoiceFooterAccountId(sale, preferences, false), "");
  assert.equal(
    invoiceFooterAccountId({ type: "PURCHASE" }, preferences, true),
    "",
  );
  assert.equal(
    invoiceFooterAccountId({ ...sale, footerAccountId: "" }, preferences, true),
    "",
  );
  assert.equal(
    invoiceFooterAccountId(
      { ...sale, footerAccountId: "bank" },
      preferences,
      false,
    ),
    "bank",
  );
  assert.equal(invoiceFooterAccountId(sale, invoiceDefaults, true), "");
  assert.equal(
    parseInvoicePreferences({ ...preferences, defaultPaymentAccountId: {} }),
    null,
  );
  const reset = parseInvoicePreferences({
    ...preferences,
    defaultPaymentAccountId: undefined,
  });
  assert.equal(reset.defaultPaymentAccountId, undefined);
  assert.equal(reset.bankDetails.account, "00123");
});

test("invoice payment details are scoped, verified and frozen for saved invoices", async () => {
  const { resolvePaymentFooter } = jiti(
    "../features/invoices/server/payment-footer.ts",
  );
  const { paymentRows } = jiti("../features/invoices/domain/invoice-footer.ts");
  const account = {
    name: "Collections",
    kind: "UPI",
    currency: "INR",
    id: "upi",
    details: {},
  };
  const tx = {
    paymentAccount: {
      findMany: async ({ where }) => {
        assert.deepEqual(where, {
          businessId: "business",
          archived: false,
          id: "upi",
        });
        return [account];
      },
    },
  };
  const access = { permissions: null };
  const bank = { account: "000123" };
  const draft = {
    type: "SALE",
    footerAccountId: "upi",
    paymentFooter: { upiId: "fake@bank" },
  };
  const resolve = (saved) =>
    resolvePaymentFooter(tx, "business", access, draft, bank, saved);
  assert.match(await resolve(), /Missing UPI ID/);
  assert.equal(draft.paymentFooter, undefined);
  account.details = { upiId: "payee@bank" };
  access.permissions = ["payments.accounts.view"];
  assert.match(await resolve(), /active payment account/);
  access.permissions = null;
  assert.equal(await resolve(), undefined);
  assert.equal(draft.paymentFooter.upiId, "payee@bank");
  assert.equal(draft.bankDetails, undefined);
  const saved = { ...draft };
  account.details = { upiId: "updated@bank" };
  await resolve(saved);
  assert.equal(draft.paymentFooter.upiId, "payee@bank");
  await resolve();
  assert.equal(draft.paymentFooter.upiId, "updated@bank");
  account.kind = "BANK";
  assert.match(await resolve(), /Account number/);
  account.details = {
    bankName: "Bank",
    accountNumber: "00123",
    holderName: "Holder",
    ifsc: "ABCD0123456",
    branch: "Main",
  };
  await resolve();
  assert.deepEqual(
    paymentRows(draft).find(([label]) => label === "Account number"),
    ["Account number", "00123"],
  );
  draft.footerAccountId = "";
  await resolve();
  assert.deepEqual(paymentRows(draft), [["Account number", "000123"]]);
  draft.type = "PURCHASE";
  await resolve();
  assert.deepEqual(paymentRows(draft), []);
});

test("optional account fields preserve leading zeros, ignore other account types and flag missing fields", () => {
  const form = new FormData();
  assert.deepEqual(parseDetails("BANK", form), {});
  form.set("accountNumber", "00123456");
  form.set("ifsc", "abcd0123456");
  form.set("upiId", "other@bank");
  const values = parseDetails("BANK", form);
  assert.deepEqual(values, { accountNumber: "00123456", ifsc: "ABCD0123456" });
  assert.deepEqual(missingDetails("BANK", values), [
    "Bank name",
    "Full account holder name",
    "Branch name",
  ]);
  form.set("ifsc", "invalid");
  assert.match(parseDetails("BANK", form), /IFSC/);
  assert.deepEqual(parseDetails("UPI", form), { upiId: "other@bank" });
  form.set("upiId", "name@bank&am=500");
  assert.match(parseDetails("UPI", form), /UPI ID/);
});

test("a reusable QR encodes the business, UPI address and INR without a fixed amount", () => {
  const url = new URL(upiPaymentUri("merchant@bank", "M K & Sons"));
  assert.equal(url.protocol, "upi:");
  assert.equal(url.hostname, "pay");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    pa: "merchant@bank",
    pn: "M K & Sons",
    cu: "INR",
  });
});

test("bank details stay private and only permitted users receive a printable UPI address", async () => {
  const base = {
    currency: "INR",
    receipts: [],
    entries: [],
    incoming: [],
    outgoing: [],
  };
  const tx = {
    paymentAccount: {
      findMany: async () => [
        { ...base, kind: "BANK", details: { accountNumber: "123456" } },
        { ...base, kind: "UPI", details: { upiId: "merchant@bank" } },
        {
          ...base,
          kind: "UPI",
          archived: true,
          details: { upiId: "old@bank" },
        },
      ],
    },
  };
  const view = ["payments.accounts.view"];
  const books = await readAccountBooks(tx, "business", { permissions: view });
  assert.equal(books[0].details, undefined);
  assert.equal(books[1].upiId, undefined);
  const printable = await readAccountBooks(tx, "business", {
    permissions: [...view, "payments.accounts.qr.print"],
  });
  assert.equal(printable[1].upiId, "merchant@bank");
  assert.equal(printable[2].upiId, undefined);
  assert.deepEqual(printable[1].missing, []);
});

test("the ledger carries previous movements into the opening balance and excludes later dates", () => {
  const entries = [
    { date: "2026-03-31", amount: 50000n },
    { date: "2026-04-01", amount: 1000000n },
    { date: "2026-04-30", amount: -200025n },
    { date: "2026-05-01", amount: 10000n },
  ];
  const result = accountLedger(entries, "2026-04-01", "2026-04-30");
  assert.equal(result.opening, 50000n);
  assert.equal(result.credit, 1000000n);
  assert.equal(result.debit, 200025n);
  assert.deepEqual(
    result.rows.map((row) => row.balance),
    [1050000n, 849975n],
  );
  assert.equal(result.closing, 849975n);
  assert.equal(money(-25n, "INR"), "-₹0.25");
});

test("a split payment posts once and a standalone debit never creates an invoice allocation", async () => {
  const invoice = (number) => ({ document: { number, type: "SALE" } });
  const accounts = [
    {
      id: "cash",
      name: "Cash",
      currency: "INR",
      outgoing: [],
      incoming: [],
      entries: [
        {
          id: "fee",
          date: "2026-04-02",
          direction: "DEBIT",
          amountMinor: 1500n,
          description: "Fee",
        },
      ],
      receipts: [
        {
          id: "p",
          receivedOn: "2026-04-01",
          allocations: [
            { invoice: invoice("A"), amountMinor: 600000n },
            { invoice: invoice("B"), amountMinor: 400000n },
          ],
        },
      ],
    },
  ];
  const tx = { paymentAccount: { findMany: async () => accounts } };
  const [book] = await readAccountBooks(tx, "business", {
    permissions: ["payments.accounts.view"],
  });
  assert.equal(book.movements.length, 2);
  assert.equal(book.movements[0].amount, 1000000n);
  assert.equal(book.movements[0].description, "Sale");
  assert.equal(book.movements[1].amount, -1500n);
  const [row] = standaloneActivity(
    [{ ...book.movements[1], accountId: "cash" }],
    [book],
  );
  assert.equal(row.type, "PURCHASE");
  assert.equal(row.amount, 1500n);
  assert.deepEqual(row.invoices, []);
});

test("a cash deposit appears on both ledgers once and leaves combined funds unchanged", async () => {
  const transfer = {
    id: "deposit",
    date: "2026-04-02",
    amountMinor: 1000000n,
    reference: "Deposit slip",
  };
  const empty = {
    currency: "INR",
    receipts: [],
    entries: [],
    incoming: [],
    outgoing: [],
  };
  const accounts = [
    {
      ...empty,
      id: "cash",
      name: "Cash",
      outgoing: [{ ...transfer, destination: { name: "Bank Account" } }],
    },
    {
      ...empty,
      id: "bank",
      name: "Bank Account",
      incoming: [{ ...transfer, source: { name: "Cash" } }],
    },
  ];
  const tx = { paymentAccount: { findMany: async () => accounts } };
  const books = await readAccountBooks(tx, "business", {
    permissions: ["payments.accounts.view"],
  });
  const [cash, bank] = books.map((book) =>
    accountLedger(book.movements, "2026-04-01", "2026-04-30"),
  );
  assert.equal(cash.debit, 1000000n);
  assert.equal(bank.credit, 1000000n);
  assert.equal(cash.closing + bank.closing, 0n);
  assert.equal(cash.rows[0].description, "Transfer to Bank Account");
  assert.equal(bank.rows[0].description, "Transfer from Cash");
  assert.equal(cash.rows[0].id, bank.rows[0].id);
  assert.ok(books.every((book) => book.movements.every((m) => !m.manual)));
});

test("payment account selection is scoped by business, currency and active status", async () => {
  const access = { permissions: ["payments.accounts.view"] };
  const tx = {
    paymentAccount: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, {
          id: "cash",
          businessId: "b",
          currency: "INR",
          archived: false,
        });
        return null;
      },
    },
  };
  assert.match(
    await validatePaymentAccount(tx, access, "b", "cash", "INR"),
    /active account/,
  );
  assert.match(
    await validatePaymentAccount(tx, { permissions: [] }, "b", "cash", "INR"),
    /cannot use/,
  );
});
