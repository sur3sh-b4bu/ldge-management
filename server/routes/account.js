const { getPool } = require('../db/mysql');
const { hashPassword, matchesPassword, strong, passwordFailure } = require('../utils/password');
const { challenge, notifyPasswordChange, invalidateCodes } = require('../utils/otp');
const { issueSession, revokeSessions } = require('../utils/discount');

module.exports = async function editAccount(req, res) {
  const { id, currentPassword, newPassword } = req.body;
  const clean = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const username = clean(req.body.username);
  const email = clean(req.body.email);
  if (!Number.isSafeInteger(id) || !username || username.length > 50 || /\s/.test(username) ||
      email.length > 100 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ||
      (newPassword && (!strong(newPassword) || newPassword !== req.body.confirmPassword))) {
    return res.status(400).json({error:'Check your username, email and password length.'});
  }
  try {
    const db = await getPool();
    const lookup = 'SELECT id, username, email, password_failures, password, full_name, role, avatar_url, phone FROM users WHERE id=? AND is_active=1 AND COALESCE(is_deleted,0)=0';
    const [[account]] = await db.query(lookup, [id]);
    if (require('../utils/password').isMaster(account)) return res.status(403).json({error:'Master credentials cannot be edited through a guest profile.'});
    if (!account || !account.email) return res.status(403).json({error:'Sign in again to edit this account.'});
    const original = clean(account.email);
    const changed = original !== email;
    if (username.includes('@') && username !== clean(account.username)) {
      return res.status(400).json({error:'Choose a username without @.'});
    }
    if (!changed && username === account.username && !newPassword) {
      return res.status(400).json({error:'No changes to save.'});
    }

    async function save(request, response) {
      let connection;
      try {
        if (newPassword && await matchesPassword(newPassword, account.password)) {
          return response.status(400).json({error:'Choose a different password.'});
        }
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [[now]] = await connection.query(lookup + ' FOR UPDATE', [id]);
        if (!now || now.email !== account.email || now.password !== account.password || now.username !== account.username) {
          await connection.rollback();
          return response.status(409).json({error:'Account changed. Sign in again.'});
        }
        const [conflicts] = await connection.query(
          'SELECT id FROM users WHERE id <> ? AND (username IN (?,?) OR email IN (?,?)) FOR UPDATE',
          [id, username, email, username, email]);
        if (conflicts.length) {
          await connection.rollback();
          return response.status(409).json({error:'Username or email is already in use.'});
        }
        const password = newPassword ? await hashPassword(newPassword) : now.password;
        await connection.query('UPDATE users SET username=?, email=?, password=?, password_failures=0 WHERE id=?', [username,email,password,id]);
        if (changed) await connection.query('UPDATE guests SET email=? WHERE LOWER(email)=?', [email,original]);
        await connection.commit();
        if (newPassword || changed) {
          revokeSessions(id);
          invalidateCodes(original);
          if (newPassword) void notifyPasswordChange(original,email);
        }
        const {password: hidden, password_failures: failures, ...profile} = now;
        response.json({message:'Account updated.', user:{...profile, username, email, deskToken:issueSession(now)}});
      } catch (err) {
        if (connection) await connection.rollback();
        response.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500).json({error:'Could not update your account. Check for duplicate details.'});
      } finally {
        connection?.release();
      }
    }

    function confirmNewAddress(request, response) {
      return changed ? challenge(request, response, email, save) : save(request, response);
    }
    if (!currentPassword || account.password_failures >= 5) return challenge(req, res, original, confirmNewAddress);
    if (!await matchesPassword(currentPassword, account.password)) {
      return passwordFailure(db,id,res,403);
    }
    return confirmNewAddress(req, res);
  } catch {
    return res.status(500).json({error:'Could not open your account.'});
  }
};
