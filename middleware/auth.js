/**
 * Role-Based Access Control (RBAC) Middleware:
 * Verifies that the incoming request is made by an authorized administrator (role === 'admin').
 * The user's role is provided via the 'x-user-role' header or session.
 * If role !== 'admin', mutating actions (POST, PUT, PATCH, DELETE) are rejected with HTTP 403 Forbidden.
 */
function requireAdmin(req, res, next) {
  const role = (req.headers['x-user-role'] || '').toString().toLowerCase().trim();

  if (role === 'admin') {
    return next();
  }

  return res.status(403).json({
    code: 'ADMIN_ROLE_REQUIRED',
    error: 'Access Denied: Administrator privileges are required to add, edit, or delete items. Regular users are not permitted to modify system records.'
  });
}

module.exports = { requireAdmin };
