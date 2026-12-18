const { randomBytes } = require('node:crypto');
const { getPool } = require('../db/mysql');
const sessions = new Map();
setInterval(() => {
  for (const [key, session] of sessions) if (session.until <= Date.now()) sessions.delete(key);
}, 600000).unref();

function issueDeskToken(user) {
  if (!['admin', 'staff'].includes(user.role)) return;
  return issueSession(user);
}

function currentSession(req) {
  const session = sessions.get(req.get('Authorization')?.replace(/^Bearer /, ''));
  return session?.until > Date.now() ? session : null;
}

function revokeSessions(id) {
  for (const [token, session] of sessions) if (session.id === id) sessions.delete(token);
}

function issueSession(user) {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { id: user.id, until: Date.now() + 43200000 });
  return token;
}

const signatures = { 'application/pdf': '255044462d', 'image/jpeg': 'ffd8ff', 'image/png': '89504e470d0a1a0a' };
function validDocument(file) {
  if (typeof file !== 'string') return false;
  const match = /^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(file);
  if (!match) return false;
  const bytes = Buffer.from(match[2], 'base64');
  return bytes.length <= 2097152 && bytes.subarray(0, 8).toString('hex').startsWith(signatures[match[1]]);
}

function validateDiscount(req, res, next) {
  const request = req.body?.discount;
  if (request == null) return next();
  const { reason, documents } = request;
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 500 ||
      !Array.isArray(documents) || documents.length < 1 || documents.length > 2 || !documents.every(validDocument)) {
    return res.status(400).json({ error: 'Add a reason and one or two PDF, JPEG or PNG files up to 2 MB each.' });
  }
  req.discount = { reason: reason.trim(), documents: JSON.stringify(documents) };
  next();
}

// Multi-room callers already own their transaction.
async function insertBooking(db, request, sql, params) {
  if (!request) return db.query(sql, params);
  const owns = typeof db.getConnection === 'function';
  const conn = owns ? await db.getConnection() : db;
  try {
    if (owns) await conn.beginTransaction();
    const result = await conn.query(sql, params);
    await conn.query('INSERT INTO discount_requests (booking_id, reason, documents) VALUES (?, ?, ?)',
      [result[0].insertId, request.reason, request.documents]);
    if (owns) await conn.commit();
    return result;
  } catch (err) {
    if (owns) await conn.rollback();
    throw err;
  } finally {
    if (owns) conn.release();
  }
}

async function requireAccountAdmin(req, res, next) {
  const session = sessions.get(req.get('Authorization')?.replace(/^Bearer /, ''));
  if (!session || session.until <= Date.now()) return res.status(401).json({error:'Sign in again as an administrator.'});
  try {
    const db = await getPool();
    const [rows] = await db.query("SELECT id, full_name FROM users WHERE id = ? AND role = 'admin' AND is_active = 1 AND COALESCE(is_deleted,0) = 0", [session.id]);
    if (!rows.length) return res.sendStatus(403);
    req.admin = rows[0];
    next();
  } catch {
    res.sendStatus(500);
  }
}

async function readDiscount(req, res) {
  const session = sessions.get(req.get('Authorization')?.replace(/^Bearer /, ''));
  if (!session || session.until <= Date.now()) return res.status(401).json({ error: 'Sign in again to review documents.' });
  try {
    const db = await getPool();
    const [rows] = await db.query(`SELECT d.reason, d.documents FROM discount_requests d
      JOIN users u ON u.id = ? AND u.is_active = 1 AND COALESCE(u.is_deleted,0) = 0 AND u.role IN ('admin','staff')
      WHERE d.booking_id = ?`, [session.id, req.params.id]);
    if (!rows.length) return res.sendStatus(404);
    res.set('Cache-Control','no-store').json({ reason: rows[0].reason, documents: JSON.parse(rows[0].documents) });
  } catch {
    res.sendStatus(500);
  }
}
module.exports = { revokeSessions, issueSession, currentSession, requireAccountAdmin, issueDeskToken, validateDiscount, insertBooking, readDiscount };
