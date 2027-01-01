const test = require('node:test');
const assert = require('node:assert/strict');
const { createJiti } = require('jiti');
const jiti = createJiti(__filename);
const { billingStatus, billingGraceEndsAt } = jiti(
  '../features/subscription/billing-policy.ts',
);
const { isPlanDowngrade, upgradeRestriction } = jiti(
  '../features/subscription/upgrade.ts',
);
const { permits } = jiti('../features/business-team/permissions.ts');

test('paid subscriptions get exactly ten India-calendar grace days', () => {
  const paidThrough = new Date('2027-01-01T00:00:00.000Z');
  assert.equal(
    billingStatus('MONTHLY', paidThrough, new Date('2027-01-01T18:29:00Z')),
    'active',
  );
  assert.equal(
    billingStatus('MONTHLY', paidThrough, new Date('2027-01-02T00:00:00Z')),
    'grace',
  );
  assert.equal(
    billingStatus('MONTHLY', paidThrough, new Date('2027-01-11T18:29:00Z')),
    'grace',
  );
  assert.equal(
    billingStatus('MONTHLY', paidThrough, new Date('2027-01-11T18:30:00Z')),
    'past_due',
  );
  assert.equal(billingGraceEndsAt(paidThrough), '2027-01-11');
});

test('free and one-time plans do not expire; undated recurring accounts stay legacy', () => {
  const now = new Date('2027-01-01T00:00:00Z');
  assert.equal(billingStatus('FREE', null, now), 'free');
  assert.equal(billingStatus('ONE_TIME', null, now), 'one_time');
  assert.equal(billingStatus('MONTHLY', null, now), 'legacy');
});

test('past-due subscriptions allow viewing and exports but block writes', () => {
  const access = {
    owner: true,
    permissions: [
      'business.users.view',
      'sales.invoice.export',
      'sales.invoice.create',
    ],
    limits: {},
    plan: 'Paid',
    agreementPending: false,
    billingPastDue: true,
  };
  assert.equal(permits(access, 'business.users.view'), true);
  assert.equal(permits(access, 'sales.invoice.export'), true);
  assert.equal(permits(access, 'sales.invoice.create'), false);
});

test('downgrades preserve records and are allowed while removed grants are detected', () => {
  const lowerPlan = {
    id: 'lower',
    name: 'Lower',
    description: '',
    billingInterval: 'MONTHLY',
    pricePaise: 1000,
    active: true,
    customerVisible: true,
    revision: 1,
    permissions: ['gst.overview.view'],
    limits: { businesses: 1, monthly_invoices: 10 },
  };
  assert.equal(
    isPlanDowngrade(
      lowerPlan,
      'current',
      ['gst.overview.view', 'sales.invoice.create'],
      { businesses: 3, monthly_invoices: 100 },
    ),
    true,
  );
  assert.equal(
    upgradeRestriction(lowerPlan, 'current'),
    null,
  );
  assert.equal(
    upgradeRestriction(lowerPlan, 'lower'),
    'Current plan',
  );
  assert.equal(
    upgradeRestriction(lowerPlan, 'lower', true),
    null,
  );
});
