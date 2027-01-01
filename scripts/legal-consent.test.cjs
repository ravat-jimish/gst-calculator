const test = require('node:test');
const assert = require('node:assert/strict');
const { createJiti } = require('jiti');
const jiti = createJiti(__filename);
const {
  analyticsConsentExpiry,
  hasActiveAnalyticsConsent,
} = jiti('../lib/analytics-consent.ts');

test('analytics consent expires six calendar months after a decision', () => {
  const decidedAt = new Date('2027-01-15T10:30:00.000Z');
  assert.equal(
    analyticsConsentExpiry(decidedAt).toISOString(),
    '2027-07-15T10:30:00.000Z',
  );
});

test('calendar-month expiry clamps to the last day of the target month', () => {
  assert.equal(
    analyticsConsentExpiry(
      new Date('2027-08-31T10:30:00.000Z'),
    ).toISOString(),
    '2028-02-29T10:30:00.000Z',
  );
});

test('analytics is active only for an unexpired opt-in', () => {
  const now = new Date('2027-07-15T10:30:00.000Z');
  assert.equal(
    hasActiveAnalyticsConsent(
      { enabled: true, expiresAt: new Date('2027-07-15T10:30:00.001Z') },
      now,
    ),
    true,
  );
  assert.equal(
    hasActiveAnalyticsConsent(
      { enabled: true, expiresAt: now },
      now,
    ),
    false,
  );
  assert.equal(
    hasActiveAnalyticsConsent(
      { enabled: false, expiresAt: new Date('2027-12-01T00:00:00.000Z') },
      now,
    ),
    false,
  );
  assert.equal(hasActiveAnalyticsConsent(null, now), false);
});
