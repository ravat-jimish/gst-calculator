export const INVITATION_TTL_DAYS = 30;

export function invitationExpiresAt(now = new Date()) {
  const expiresAt = new Date(now);
  expiresAt.setUTCDate(expiresAt.getUTCDate() + INVITATION_TTL_DAYS);
  return expiresAt;
}

export function isInvitationExpired(expiresAt: Date | null, now = new Date()) {
  return !expiresAt || expiresAt.getTime() <= now.getTime();
}
