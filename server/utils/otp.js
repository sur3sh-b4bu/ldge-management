const { randomInt, randomUUID } = require('node:crypto');
const nodemailer = require('nodemailer');
const path = require('node:path');
const fs = require('node:fs');
const env = path.resolve(__dirname, '../.env');
if (fs.existsSync(env)) process.loadEnvFile(env);

const pending = new Map();
const sent = new Map();
const failures = new Map();
const cooldown = 15 * 60000;
const paused = res => res.status(429).json({error:'Five incorrect codes. Wait 15 minutes before requesting another code.'});
const lifetime = 300000;
setInterval(() => {
  for (const [id, item] of pending) if (item.expires <= Date.now()) pending.delete(id);
  for (const [email, record] of failures) if (record.until <= Date.now()) failures.delete(email);
  for (const [key, times] of sent) if (times.at(-1) <= Date.now() - 3600000) sent.delete(key);
}, 60000).unref();

async function challenge(req, res, address, finish) {
  const email = address?.trim().toLowerCase();
  if (!email || email.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) {
    return res.status(400).json({ error: 'A valid account email is required for verification.' });
  }
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');
  const unavailable = () => res.status(503).json({ error: 'Cannot send verification email. Check the server Gmail configuration.' });
  if (!user || !pass) return unavailable();

  const now = Date.now();
  if (failures.get(email)?.until <= now) failures.delete(email);
  if (failures.get(email)?.count >= 5) return paused(res);
  const limits = [[email, 6], [req.ip, 30], ['total', 100]];
  for (const [key, limit] of limits) {
    const times = (sent.get(key) || []).filter(t => t > now - 3600000);
    if (times.length >= limit || (key === email && times.at(-1) > now - 30000 &&
        [...pending.values()].some(item => item.email === email))) {
      return res.status(429).json({ error: 'Too many verification requests. Please try again later.' });
    }
    sent.set(key, times);
  }
  for (const [key] of limits) sent.get(key).push(now);

  const code = String(randomInt(100000, 1000000));
  const challengeId = randomUUID();
  try {
    const mail = nodemailer.createTransport({ service: 'gmail', auth: { user, pass },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
    await mail.sendMail({
      from: user, to: { address: email, name: '' },
      subject: req.resetFlow ? 'Reset your LodgePro password' : 'Your LodgePro verification code',
      text: 'Your LodgePro code is ' + code + '. It expires in 5 minutes. Never share this code.'
    });
  } catch {
    return unavailable();
  }
  for (const [id, item] of pending) if (item.email === email) pending.delete(id);
  pending.set(challengeId, { email, code, expires: Date.now() + lifetime,
    body: req.body, finish });
  res.status(202).json({ challengeId, destination: email[0] + '***@' + email.split('@')[1] });
}

function verify(req, res) {
  const { challengeId, code } = req.body;
  const item = pending.get(challengeId);
  if (!item || item.expires <= Date.now()) {
    pending.delete(challengeId);
    return res.status(410).json({ error: 'Code expired or replaced. Please start again.' });
  }
  const record = failures.get(item.email);
  if (record?.count >= 5 && record.until > Date.now()) return paused(res);
  if (code !== item.code) {
    const count = (record?.until > Date.now() ? record.count : 0) + 1;
    failures.set(item.email,{count,until:Date.now()+cooldown});
    if (count < 5) return res.status(401).json({error:'Incorrect code. Attempts remaining: ' + (5-count)});
    pending.delete(challengeId);
    return paused(res);
  }
  failures.delete(item.email);
  pending.delete(challengeId);
  // Repeat the original account checks using only the server-held request.
  req.body = item.body;
  req.verifiedEmail = item.email;
  return item.finish(req, res);
}

function invalidateCodes(email) {
  for (const [id,item] of pending) if (item.email === email) pending.delete(id);
}

async function notifyPasswordChange(...addresses) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');
  const mail = nodemailer.createTransport({service:'gmail',auth:{user,pass},connectionTimeout:10000,socketTimeout:15000});
  for (const address of new Set(addresses)) {
    try {
      await mail.sendMail({from:user,to:{address,name:''},subject:'Your LodgePro password changed',
        text:'Your LodgePro password was changed at ' + new Date().toISOString() +
          '. If you did not make this change, use Forgot password immediately and contact lodge management.'});
    } catch { console.warn('Password change notification could not be delivered.'); }
  }
}

module.exports = { challenge, verify, notifyPasswordChange, invalidateCodes };
