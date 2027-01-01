const test = require("node:test");
const assert = require("node:assert/strict");
const { createJiti } = require("jiti");
const jiti = createJiti(__filename);
const {
  canCancelClosure,
  canExportDuringClosure,
  deletionSchedule,
} = jiti("../features/privacy/policy.ts");

test("account closure retains an exact 30-day export window by default", () => {
  const requestedAt = new Date("2027-01-01T10:00:00.000Z");
  const deletionAt = deletionSchedule(requestedAt, false);
  assert.equal(deletionAt.toISOString(), "2027-01-31T10:00:00.000Z");
  assert.equal(canExportDuringClosure(deletionAt, false, requestedAt), true);
  assert.equal(canCancelClosure(deletionAt, requestedAt), true);
});

test("skipping the export window schedules deletion now and closes export access", () => {
  const requestedAt = new Date("2027-01-01T10:00:00.000Z");
  const deletionAt = deletionSchedule(requestedAt, true);
  assert.equal(deletionAt.getTime(), requestedAt.getTime());
  assert.equal(canExportDuringClosure(deletionAt, true, requestedAt), false);
  assert.equal(canCancelClosure(deletionAt, requestedAt), false);
});

test("a matured closure cannot be cancelled or used to export data", () => {
  const requestedAt = new Date("2027-01-01T10:00:00.000Z");
  const deletionAt = deletionSchedule(requestedAt, false);
  const dueAt = new Date("2027-01-31T10:00:00.000Z");
  assert.equal(canExportDuringClosure(deletionAt, false, dueAt), false);
  assert.equal(canCancelClosure(deletionAt, dueAt), false);
});
