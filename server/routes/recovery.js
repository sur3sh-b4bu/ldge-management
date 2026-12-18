const router = require('express').Router();
const { randomBytes } = require('node:crypto');
const { getPool } = require('../db/mysql');
const { challenge, invalidateCodes, notifyPasswordChange } = require('../utils/otp');
const { strong, hashPassword, matchesPassword } = require('../utils/password');
const { revokeSessions } = require('../utils/discount');

const tickets = new Map();
setInterval(() => {
  for (const [key, ticket] of tickets) if (ticket.expires <= Date.now()) tickets.delete(key);
}, 60000).unref();

router.post('/forgot-password', async (req,res) => {
  const identifier = typeof req.body.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
  if (!identifier) return res.status(400).json({error:'Enter your username or registered email.'});
  try {
    const db = await getPool();
    const [[user]] = await db.query(`SELECT id,email,password,username,role FROM users WHERE (username=? OR email=?)
      AND is_active=1 AND COALESCE(is_deleted,0)=0 LIMIT 1`,[identifier,identifier]);
    if (require('../utils/password').isMaster(user)) return res.status(403).json({error:'Master login uses ID and password only. Email reset is disabled.'});
    if (!user?.email) return res.status(400).json({error:'Check your account details or contact the lodge.'});
    req.resetFlow = true;
    return challenge(req,res,user.email,(verified,response)=>{
      const resetToken = randomBytes(32).toString('hex');
      tickets.set(resetToken,{...user,expires:Date.now()+300000});
      response.json({resetToken});
    });
  } catch {
    res.status(500).json({error:'Could not start password recovery.'});
  }
});

router.post('/reset-password', async (req,res) => {
  const {resetToken,newPassword,confirmPassword} = req.body;
  const ticket = tickets.get(resetToken);
  const expired = () => res.status(410).json({error:'Verification expired. Request a fresh code.'});
  if (!ticket || ticket.expires <= Date.now()) return expired();
  if (!strong(newPassword) || newPassword !== confirmPassword) {
    return res.status(400).json({error:'Enter a strong password and matching confirmation.'});
  }
  try {
    if (await matchesPassword(newPassword,ticket.password)) {
      return res.status(400).json({error:'Choose a different password.'});
    }
    const hash = await hashPassword(newPassword);
    if (!tickets.delete(resetToken) || ticket.expires <= Date.now()) return expired();
    const db = await getPool();
    const [result] = await db.query(`UPDATE users SET password=?,password_failures=0
      WHERE id=? AND email=? AND BINARY password=? AND is_active=1 AND COALESCE(is_deleted,0)=0`,
      [hash,ticket.id,ticket.email,ticket.password]);
    if (!result.affectedRows) return expired();
    revokeSessions(ticket.id);
    invalidateCodes(ticket.email.toLowerCase());
    void notifyPasswordChange(ticket.email);
    res.json({message:'Password updated. Sign in with your new password.'});
  } catch {
    res.status(500).json({error:'Unable to reset password. Request a fresh code.'});
  }
});
module.exports = router;
