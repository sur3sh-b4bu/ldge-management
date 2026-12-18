const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 32);
  return 'scrypt$' + salt + '$' + key.toString('base64');
}

async function matchesPassword(password, stored) {
  if (typeof password !== 'string' || !password || !stored || stored === 'google_oauth_verified') return false;
  if (!stored.startsWith('scrypt$')) return stored === password;
  const [,salt,encoded] = stored.split('$');
  if (!salt || !encoded) return false;
  const key = Buffer.from(encoded, 'base64');
  return key.length === 32 && timingSafeEqual(key, await derive(password, salt, 32));
}

function strong(password) {
  return typeof password === 'string' && password.length >= 12 && password.length <= 128 &&
    /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9\s]/.test(password);
}

function isMaster(user) {
  return user?.username === 'admin' && user.role === 'admin';
}

function masterPaused(res) {
  return res.status(429).json({code:'MASTER_PAUSED',error:'Five incorrect passwords. Try again 15 minutes after the last failed attempt.'});
}

async function masterFailure(db,id,res) {
  await db.query(`UPDATE users SET
    password_failures=LEAST(5,password_failures+1),
    master_locked_until=IF(password_failures>=5,DATE_ADD(NOW(),INTERVAL 15 MINUTE),NULL)
    WHERE id=? AND master_locked_until IS NULL`,[id]);
  const [[row]]=await db.query('SELECT password_failures FROM users WHERE id=?',[id]);
  if (row.password_failures>=5) return masterPaused(res);
  return res.status(401).json({code:'INCORRECT_PASSWORD',error:'Incorrect password. Attempts remaining: '+(5-row.password_failures)});
}

async function passwordFailure(db, id, res, status = 401) {
  await db.query('UPDATE users SET password_failures=LEAST(5,password_failures+1) WHERE id=?',[id]);
  const [[row]] = await db.query('SELECT password_failures FROM users WHERE id=?',[id]);
  const left = 5 - (row?.password_failures || 1);
  if (!left) return requireCode(res);
  return res.status(status).json({code:'INCORRECT_PASSWORD', error:'Incorrect password. Attempts remaining: ' + left});
}

function requireCode(res) {
  return res.status(429).json({code:'OTP_REQUIRED',error:'Five incorrect passwords. Verify your email to continue.'});
}

module.exports = {isMaster, masterFailure, masterPaused, hashPassword, matchesPassword, strong, passwordFailure, requireCode};
