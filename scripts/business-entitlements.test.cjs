const test = require('node:test');
const assert = require('node:assert/strict');
const { createJiti } = require('jiti');
const jiti = createJiti(__filename);
const {
  parseConfiguration,
  parseMetadata,
  buildOverrides,
  applyOverrides,
  readAssignmentOverrides,
} = jiti('../features/admin/billing/configuration.ts');

test('plan limits distinguish zero, unlimited and bounded integers', () => {
  const form = new FormData(); form.append('permissions', 'sales.invoice.create'); form.set('limit:monthly_invoices', '20'); form.set('limit:customers', '0'); form.set('limit:inventory_items', '');
  assert.deepEqual(parseConfiguration(form, ['sales.invoice.create'], ['monthly_invoices','customers','inventory_items']), { permissions: ['sales.invoice.create'], limits: { monthly_invoices: 20, customers: 0, inventory_items: null } });
  form.set('limit:customers','-1'); assert.equal(typeof parseConfiguration(form, ['sales.invoice.create'], ['monthly_invoices','customers','inventory_items']), 'string');
});

test('unknown permissions and missing or fractional limits are rejected', () => {
  const form = new FormData(); form.append('permissions','unknown'); form.set('limit:items','1');
  assert.equal(typeof parseConfiguration(form, ['valid'], ['items']), 'string');
  form.set('permissions','valid'); form.set('limit:items','0.5'); assert.equal(typeof parseConfiguration(form,['valid'],['items']), 'string');
  form.delete('limit:items'); assert.equal(typeof parseConfiguration(form,['valid'],['items']), 'string');
});

test('business overrides preserve explicit grants, denials and quotas when the plan changes', () => {
  const template = { permissions:['read','create'], limits:{ invoices:20, items:50 } };
  const desired = { permissions:['read','download'], limits:{ invoices:null, items:50 } };
  const {permissionOverrides,limitOverrides} = buildOverrides(template,desired);
  assert.deepEqual(permissionOverrides,{create:false,download:true}); assert.deepEqual(limitOverrides,{invoices:null});
  assert.deepEqual(applyOverrides({ permissions:['read','create','edit'], limits:{ invoices:10,items:100 } },permissionOverrides,limitOverrides),{permissions:['download','edit','read'],limits:{invoices:null,items:100}});
});

test('approved customer upgrades reset previous business-specific overrides', () => {
  const permissions = { "sales.invoice.create": false };
  const limits = { monthly_invoices: 500 };
  assert.deepEqual(
    readAssignmentOverrides(permissions, limits, false),
    { permissionOverrides: {}, limitOverrides: {} },
  );
  assert.deepEqual(readAssignmentOverrides(permissions, limits, true), {
    permissionOverrides: permissions,
    limitOverrides: limits,
  });
});

test('inactive paid plans may be unpriced, active paid plans require an explicit positive price', () => {
  const form = new FormData(); form.set('name','Custom'); form.set('billingInterval','MONTHLY'); form.set('price','');
  assert.equal(parseMetadata(form).pricePaise,null); form.set('active','on'); assert.equal(typeof parseMetadata(form),'string');
  form.set('price','499.25'); assert.equal(parseMetadata(form).pricePaise,49925); form.set('billingInterval','FREE'); assert.equal(parseMetadata(form).pricePaise,0);
});
