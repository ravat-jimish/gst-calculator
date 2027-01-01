const test = require('node:test');
const assert = require('node:assert/strict');
const { createJiti } = require('jiti');
const jiti = createJiti(__filename);
const {
  isAllowedDuringPendingAgreement,
  permits,
} = jiti('../features/business-team/permissions.ts');
const { acceptanceNoticeIssue } = jiti('../lib/legal-releases.ts');
const { todayInIndia } = jiti('../lib/period.ts');

test('a pending DPA preserves permitted view and export actions but blocks writes', () => {
  const access = {
    owner: true,
    permissions: null,
    limits: {},
    plan: null,
    agreementPending: true,
  };
  assert.equal(permits(access, 'gst.overview.view'), true);
  assert.equal(permits(access, 'gst.register.export_csv'), true);
  assert.equal(permits(access, 'reports.statement.email'), true);
  assert.equal(permits(access, 'sales.invoice.create'), false);
  assert.equal(permits(access, 'business.users.invite'), false);
  assert.equal(isAllowedDuringPendingAgreement('inventory.stock.adjust'), false);
});

test('acceptance-required releases must allow a full 30-day notice period', () => {
  const earliest = new Date(`${todayInIndia()}T00:00:00Z`);
  earliest.setUTCDate(earliest.getUTCDate() + 30);
  const date = earliest.toISOString().slice(0, 10);
  const previous = new Date(earliest);
  previous.setUTCDate(previous.getUTCDate() - 1);
  assert.equal(acceptanceNoticeIssue(date), null);
  assert.match(
    acceptanceNoticeIssue(previous.toISOString().slice(0, 10)),
    /30 days/,
  );
});
