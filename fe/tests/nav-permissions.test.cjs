const test = require('node:test');
const assert = require('node:assert/strict');
const { NAV_ROLE_PERMISSIONS, canAccessNav } = require('../lib/nav-permissions.js');

test('navigation page access matches backend role decorators', () => {
  assert.deepEqual(NAV_ROLE_PERMISSIONS['/reports'], ['admin', 'reporter']);
  assert.equal(canAccessNav('sales_lead', '/reports'), false);
  assert.equal(canAccessNav('viewer', '/reports'), false);
  assert.equal(canAccessNav('admin', '/reports'), true);
  assert.equal(canAccessNav('reporter', '/reports'), true);
  assert.deepEqual(NAV_ROLE_PERMISSIONS['/crawl-history'], ['admin', 'sales_lead', 'lead_finder', 'viewer']);
  assert.deepEqual(NAV_ROLE_PERMISSIONS['/assets'], ['admin', 'sales_lead', 'viewer']);
  assert.deepEqual(NAV_ROLE_PERMISSIONS['/settings'], ['admin', 'sales_lead', 'viewer']);
});
