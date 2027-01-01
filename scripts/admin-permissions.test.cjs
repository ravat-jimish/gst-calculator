const test = require('node:test');
const assert = require('node:assert/strict');
const { createJiti } = require('jiti');
const jiti = createJiti(__filename);
const { permissionKeys, effectivePermissions, hasAdminPermission, invalidGrantCombination, isAdminPermission } = jiti('../features/admin/permissions.ts');
const access = (key, granted) => ({ key, label: key, permissions: effectivePermissions(key, granted) });

test('the Super Admin retains every capability regardless of stored grants', () => {
  for (const permission of permissionKeys) assert.equal(hasAdminPermission(access('admin', []), permission), true);
});

test('dynamic grants allow and deny capabilities for custom roles', () => {
  const role = access('role_custom', ['users:read', 'users:manage']);
  assert.equal(hasAdminPermission(role, 'users:manage'), true);
  assert.equal(hasAdminPermission(role, 'businesses:read'), false);
  assert.equal(hasAdminPermission(access('role_custom', ['users:read']), 'users:manage'), false);
});

test('protected security capabilities and unknown permissions cannot be delegated', () => {
  const role = access('support', ['overview:read', 'administrators:manage', 'roles:manage', 'invalid']);
  assert.deepEqual(role.permissions, ['overview:read']);
  assert.equal(isAdminPermission('invalid'), false);
  assert.equal(hasAdminPermission(null, 'overview:read'), false);
});

test('management grants require the corresponding read capability', () => {
  assert.match(invalidGrantCombination(['users:manage']), /view users/);
  assert.match(invalidGrantCombination(['businesses:manage']), /view businesses/);
  assert.equal(invalidGrantCombination(['businesses:read','businesses:manage']), null);
  assert.deepEqual(effectivePermissions('custom', ['users:manage', 'businesses:manage']), []);
});

test('private legal review and editing require read access and remain independent', () => {
  for (const grant of ['legal:edit', 'legal:review']) {
    assert.deepEqual(effectivePermissions('custom', [grant]), []);
    assert.match(invalidGrantCombination([grant]), /view them/);
    assert.deepEqual(effectivePermissions('custom', ['legal:read', grant]), ['legal:read', grant]);
  }
  assert.deepEqual(effectivePermissions('custom', ['users:read']), ['users:read']);
});

test('only the Super Admin can publish a legal policy', () => {
  assert.equal(hasAdminPermission(access('admin', []), 'legal:publish'), true);
  assert.equal(hasAdminPermission(access('custom', ['legal:read','legal:review','legal:publish']), 'legal:publish'), false);
});
