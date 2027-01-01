const exportWindowMs = 30 * 24 * 60 * 60 * 1000;

export function deletionSchedule(requestedAt: Date, skipExportWindow: boolean) {
  return new Date(
    requestedAt.getTime() + (skipExportWindow ? 0 : exportWindowMs),
  );
}

export function canCancelClosure(deletionScheduledAt: Date, now: Date) {
  return deletionScheduledAt.getTime() > now.getTime();
}

export function canExportDuringClosure(
  deletionScheduledAt: Date | null,
  skipExportWindow: boolean,
  now: Date,
) {
  return (
    deletionScheduledAt === null ||
    (!skipExportWindow && deletionScheduledAt.getTime() > now.getTime())
  );
}
