const express = require('express');
const router = express.Router();
const { getPool } = require('../db/mysql');

const { OAuth2Client } = require('google-auth-library');
const google = new OAuth2Client();
const audience = '317734376926-jdm0dkic0kce7pcrqc7q4dju5diem4pt.apps.googleusercontent.com';
const { issueSession } = require('../utils/discount');

async function validGoogleLogin(body, email) {
  try {
    const info = body.idToken
      ? (await google.verifyIdToken({ idToken: body.idToken, audience })).getPayload()
      : await google.getTokenInfo(body.accessToken);
    const verified = info.email_verified === true || (!body.idToken && info.email_verified === 'true');
    return info.aud === audience && verified && info.email?.toLowerCase() === email;
  } catch {
    return false;
  }
}

const { challenge, verify } = require('../utils/otp');
router.post('/verify-otp', verify);
router.use(require('./recovery'));
router.post('/account', require('./account'));
const { isMaster, masterPaused, masterFailure, matchesPassword, hashPassword, strong, passwordFailure, requireCode } = require('../utils/password');

// GET /api/auth/check-account - Check if email or username already exists
router.get('/check-account', async (req, res) => {
  try {
    const { identifier } = req.query;
    if (!identifier) {
      return res.status(400).json({ error: 'Identifier (username or email) required' });
    }

    const clean = identifier.trim().toLowerCase();
    const pool = await getPool();

    const [rows] = await pool.query(
      'SELECT id, username, email, full_name FROM users WHERE (username = ? OR email = ?) AND (is_deleted = 0 OR is_deleted IS NULL) LIMIT 1',
      [clean, clean]
    );

    if (rows.length > 0) {
      res.json({
        exists: true,
        message: `Account already exists for "${clean}". Please Sign In.`,
        username: rows[0].username,
        email: rows[0].email,
        full_name: rows[0].full_name
      });
    } else {
      res.json({
        exists: false,
        message: `No existing account found for "${clean}". You can create a new account.`
      });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/register - Real User & Admin Sign Up
router.post('/register', async function register(req, res) {
  try {
    const { full_name, username, email, phone, password } = req.body;

    if (!full_name || !username || !email || !password) {
      return res.status(400).json({
        code: 'MISSING_FIELDS',
        error: 'Full name, username, email, and password are required'
      });
    }

    if (!strong(password) || password !== req.body.confirmPassword) {
      return res.status(400).json({
        code: 'WEAK_PASSWORD',
        error: 'Use a strong password and matching confirmation.'
      });
    }

    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone ? phone.trim() : null;

    const pool = await getPool();

    // 1. Check if email already exists
    const [existingEmail] = await pool.query(
      'SELECT id, username, email FROM users WHERE email = ? AND (is_deleted = 0 OR is_deleted IS NULL)',
      [cleanEmail]
    );
    if (existingEmail.length > 0) {
      return res.status(409).json({
        code: 'ACCOUNT_EXISTS',
        field: 'email',
        error: `An account with Gmail / Email "${cleanEmail}" already exists! Please Sign In.`,
        email: cleanEmail,
        username: existingEmail[0].username
      });
    }

    // 2. Check if username already exists
    const [existingUsername] = await pool.query(
      'SELECT id, username, email FROM users WHERE username = ? AND (is_deleted = 0 OR is_deleted IS NULL)',
      [cleanUsername]
    );
    if (existingUsername.length > 0) {
      return res.status(409).json({
        code: 'ACCOUNT_EXISTS',
        field: 'username',
        error: `Username "${cleanUsername}" is already taken! Please choose another or Sign In.`,
        username: cleanUsername
      });
    }

    if (!req.verifiedEmail) return challenge(req, res, cleanEmail, register);

    const assignedRole = 'user';

    const [result] = await pool.query(
      `INSERT INTO users (username, email, password, full_name, role, phone, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [cleanUsername, cleanEmail, await hashPassword(password), full_name.trim(), assignedRole, cleanPhone]
    );

    const newUser = {
      id: result.insertId,
      username: cleanUsername,
      email: cleanEmail,
      full_name: full_name.trim(),
      role: assignedRole,
      phone: cleanPhone
    };

    res.status(201).json({
      message: 'Account created successfully',
      user: {...newUser, deskToken: issueSession(newUser)}
    });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Failed to create account: ' + err.message });
  }
});

// POST /api/auth/login - Real Sign In (Username or Email + Password)
router.post('/login', async function login(req, res) {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({
        code: 'MISSING_FIELDS',
        error: 'Username/Email and password are required'
      });
    }

    const identifier = username.trim().toLowerCase();
    const pool = await getPool();

    // 1. Check if user exists at all (by username OR email)
    const [existingUsers] = await pool.query(
      `SELECT id, username, email, full_name, role, phone, avatar_url, password, password_failures, is_active, first_login_at, master_locked_until, master_locked_until > NOW() AS paused
       FROM users
       WHERE (username = ? OR email = ?) AND (is_deleted = 0 OR is_deleted IS NULL)
       LIMIT 1`,
      [identifier, identifier]
    );

    if (existingUsers.length === 0) {
      return res.status(404).json({
        code: 'ACCOUNT_NOT_FOUND',
        error: `No account exists with username/email "${identifier}". Please create an account in Sign Up.`,
        identifier: identifier
      });
    }

    const user = existingUsers[0];

    const master = isMaster(user);
    if (master) {
      if (identifier !== user.username) return res.status(403).json({error:'Use the master ID and password.'});
      if (user.paused) return masterPaused(res);
      if (user.master_locked_until || user.password_failures >= 5) {
        await pool.query(`UPDATE users SET password_failures=0,master_locked_until=NULL
          WHERE id=? AND (master_locked_until<=NOW() OR (master_locked_until IS NULL AND password_failures>=5))`,[user.id]);
      }
    } else if (user.password_failures >= 5 && !req.verifiedEmail) return requireCode(res);
    if (!await matchesPassword(password, user.password)) {
      if (master) return masterFailure(pool,user.id,res);
      return passwordFailure(pool,user.id,res);
    }

    // Check active state
    if (!user.is_active) {
      return res.status(403).json({
        code: 'ACCOUNT_DEACTIVATED',
        error: 'This account has been deactivated. Please contact lodge management.'
      });
    }

    if (!master && !user.first_login_at && !req.verifiedEmail) return challenge(req, res, user.email, login);
    if (req.verifiedEmail && req.verifiedEmail !== user.email?.trim().toLowerCase()) {
      return res.status(403).json({ error: 'Account changed. Sign in again.' });
    }

    if (user.password_failures) await pool.query('UPDATE users SET password_failures=0 WHERE id=?',[user.id]);
    if (!user.first_login_at) await pool.query('UPDATE users SET first_login_at = NOW() WHERE id = ?', [user.id]);

    res.json({
      message: `Welcome back, ${user.full_name}!`,
      user: {
        deskToken: issueSession(user),
        id: user.id,
        username: user.username,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        phone: user.phone,
        avatar_url: user.avatar_url
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication failed: ' + err.message });
  }
});

// POST /api/auth/google-login - Real Google OAuth 2.0 Sign In
router.post(['/google-login', '/admin-google-login'], async function googleLogin(req, res) {
  try {
    const { email, full_name, avatar_url } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Gmail email address is required' });
    }

    const cleanEmail = email.toLowerCase().trim();

    const displayName = full_name || cleanEmail.split('@')[0];
    const usernameFromEmail = cleanEmail.split('@')[0];

    const pool = await getPool();

    // 1. Check if user already exists in users table (by verified email)
    let [users] = await pool.query(
      'SELECT id, username, email, full_name, role, phone, avatar_url, is_active, first_login_at, password_failures FROM users WHERE email = ? AND (is_deleted = 0 OR is_deleted IS NULL) LIMIT 1',
      [cleanEmail]
    );

    let user;
    const isExistingAccount = users.length > 0;
    if (isMaster(users[0])) return res.status(403).json({error:'Use the master ID and password.'});

    if (!req.verifiedEmail) {
      if (!users[0]?.first_login_at || users[0]?.password_failures >= 5) return challenge(req, res, cleanEmail, googleLogin);
      if ((!req.body.idToken && !req.body.accessToken) || !await validGoogleLogin(req.body, cleanEmail)) {
        return res.status(403).json({ error: 'Use the Google sign-in button or sign in with your password.' });
      }
    }
    if (isExistingAccount) {
      user = users[0];
      if (!user.is_active) {
        return res.status(403).json({
          code: 'ACCOUNT_DEACTIVATED',
          error: 'This account has been deactivated by Lodge Admin. Please contact lodge management.'
        });
      }
      // Update details from real Google profile
      await pool.query(
        'UPDATE users SET password_failures=0, first_login_at = COALESCE(first_login_at, NOW()), full_name = ?, avatar_url = ?, email = ? WHERE id = ?',
        [displayName, avatar_url || user.avatar_url, cleanEmail, user.id]
      );
      user.full_name = displayName;
      user.avatar_url = avatar_url || user.avatar_url;
      user.email = cleanEmail;
    } else {
      // New Google sign-ins:
      // Only designated master admin accounts get 'admin', all other users strictly get role: 'user'!
      const isAdminAccount = cleanEmail === 'sureshbabu.time@gmail.com' || 
                             cleanEmail === 'sureshbabu.b.info@gmail.com' || 
                             cleanEmail === 'admin@gmail.com';
      const assignedRole = isAdminAccount ? 'admin' : 'user';

      const [insertUser] = await pool.query(
        `INSERT INTO users (username, email, password, full_name, role, phone, avatar_url, is_active, first_login_at)
         VALUES (?, ?, 'google_oauth_verified', ?, ?, '9999999999', ?, 1, NOW())`,
        [usernameFromEmail, cleanEmail, displayName, assignedRole, avatar_url || null]
      );
      user = {
        id: insertUser.insertId,
        username: usernameFromEmail,
        email: cleanEmail,
        full_name: displayName,
        role: assignedRole,
        phone: '9999999999',
        avatar_url: avatar_url || null
      };
    }

    res.json({
      message: isExistingAccount
        ? `Existing account found for ${cleanEmail}. Welcome back, ${displayName}!`
        : `Google account registered. Welcome to LodgePro, ${displayName}!`,
      isExistingAccount,
      user: {
        deskToken: issueSession(user),
        id: user.id,
        username: user.username,
        email: user.email,
        full_name: user.full_name,
        role: user.role || 'user',
        phone: user.phone,
        avatar_url: user.avatar_url
      }
    });
  } catch (err) {
    console.error('Google OAuth error:', err);
    res.status(500).json({ error: 'Google authentication failed: ' + err.message });
  }
});

module.exports = router;
