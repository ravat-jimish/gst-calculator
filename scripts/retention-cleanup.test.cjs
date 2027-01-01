const test = require('node:test');
const assert = require('node:assert/strict');
const { createJiti } = require('jiti');
const jiti = createJiti(__filename);
const {
  INVITATION_TTL_DAYS,
  invitationExpiresAt,
  isInvitationExpired,
} = jiti('../features/business-team/invitation-policy.ts');

test('new and resent invitations expire after 30 days', () => {
  const createdAt = new Date('2027-01-01T10:00:00.000Z');
  const expiresAt = invitationExpiresAt(createdAt);
  assert.equal(INVITATION_TTL_DAYS, 30);
  assert.equal(expiresAt.toISOString(), '2027-01-31T10:00:00.000Z');
});

test('an invitation expires at its deadline and a missing deadline is invalid', () => {
  const deadline = new Date('2027-01-31T10:00:00.000Z');
  assert.equal(
    isInvitationExpired(deadline, new Date('2027-01-31T09:59:59.999Z')),
    false,
  );
  assert.equal(isInvitationExpired(deadline, deadline), true);
  assert.equal(isInvitationExpired(null, new Date('2027-01-01T00:00:00.000Z')), true);
});
