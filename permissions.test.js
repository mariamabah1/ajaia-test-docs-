const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveRole, canRead, canEdit, canManageSharing, canDelete } = require('../lib/permissions');

test('owner always resolves to owner, regardless of a stale share role', () => {
  assert.equal(resolveRole('nene', 'nene', 'viewer'), 'owner');
});
test('explicit editor and viewer shares resolve to their assigned roles', () => {
  assert.equal(resolveRole('nene', 'maya', 'editor'), 'editor');
  assert.equal(resolveRole('nene', 'alex', 'viewer'), 'viewer');
});
test('users without a share cannot access a document', () => {
  assert.equal(resolveRole('nene', 'alex', null), null);
  assert.equal(resolveRole('nene', '', 'editor'), null);
});
test('viewers can read but cannot edit, share, or delete', () => {
  assert.equal(canRead('viewer'), true);
  assert.equal(canEdit('viewer'), false);
  assert.equal(canManageSharing('viewer'), false);
  assert.equal(canDelete('viewer'), false);
});
test('editors can edit but cannot manage sharing or delete', () => {
  assert.equal(canRead('editor'), true);
  assert.equal(canEdit('editor'), true);
  assert.equal(canManageSharing('editor'), false);
  assert.equal(canDelete('editor'), false);
});
test('only owners can manage sharing and delete documents', () => {
  assert.equal(canEdit('owner'), true);
  assert.equal(canManageSharing('owner'), true);
  assert.equal(canDelete('owner'), true);
  assert.equal(canRead(null), false);
});
