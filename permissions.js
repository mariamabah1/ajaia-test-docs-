/** Centralized authorization policy for the demo workspace. */
function resolveRole(ownerId, userId, sharedRole = null) {
  if (!ownerId || !userId) return null;
  if (ownerId === userId) return 'owner';
  return sharedRole === 'editor' || sharedRole === 'viewer' ? sharedRole : null;
}
function canRead(role) { return role === 'owner' || role === 'editor' || role === 'viewer'; }
function canEdit(role) { return role === 'owner' || role === 'editor'; }
function canManageSharing(role) { return role === 'owner'; }
function canDelete(role) { return role === 'owner'; }
module.exports = { resolveRole, canRead, canEdit, canManageSharing, canDelete };
