const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mail = require('nodemailer');
const db = require('./db/mysql');

test('login requires a single-use email code', async t => {
  const account = { id: 4, email: 'person@example.org', username: 'person', password: 'secret', role: 'user', is_active: 1 };
  let code;
  t.mock.method(db, 'getPool', async () => ({ query: async () => [[account]] }));
  const auth = require('./routes/auth');
  process.env.GMAIL_USER = 'test@example.org';
  process.env.GMAIL_APP_PASSWORD = 'fake';
  t.mock.method(mail, 'createTransport', () => ({
    async sendMail(message) {
      if (message.to.address === 'fail@example.org') throw Error('SMTP failure');
      if (message.subject.includes('changed')) return;
      code = message.text.match(/[0-9]{6}/)[0];
    }
  }));
  const app = express();
  app.use(express.json(), auth);
  app.use('/settings', require('./routes/settings'));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await require('node:events').once(server, 'listening');
  async function post(route, body, status) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/' + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const json = await res.json();
    assert.equal(res.status, status, JSON.stringify(json));
    return json;
  }
  await post('login', { username: 'person', password: 'bad' }, 401);
  assert.equal(code, undefined);
  const challenge = await post('settings/login', account, 202);
  assert.ok(challenge.challengeId && !challenge.user && !challenge.code);
  await post('verify-otp', { ...challenge, code: '000000' }, 401);
  const verified = await post('verify-otp', { ...challenge, code }, 200);
  assert.equal(verified.user.id, account.id);
  await post('verify-otp', { ...challenge, code }, 410);
  account.first_login_at = '2026-01-01';
  const repeat = await post('login', account, 200);
  assert.equal(repeat.user.id, account.id);
  await post('google-login', {email:account.email}, 403);
  t.mock.method(require('google-auth-library').OAuth2Client.prototype, 'verifyIdToken', async ({audience}) => ({
    getPayload: () => ({ aud: audience, email_verified: true, email: account.email })
  }));
  await post('google-login', {email:account.email,idToken:'mock'}, 200);
  delete account.first_login_at;
  const google = await post('admin-google-login', {email:'next@example.org'}, 202);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 301000);
  await post('verify-otp', { ...google, code }, 410);
  await post('google-login', {email:'fail@example.org'}, 503);
  let inserts = 0;
  let guestQueries = 0;
  db.getPool.mock.mockImplementation(async () => ({
    query: async sql => {
      if (/guests/i.test(sql)) guestQueries++;
      if (sql.includes('INSERT INTO users')) inserts++;
      return sql.includes('INSERT') ? [{ insertId: 7 }] : [[]];
    }
  }));
  const signup = await post('register', { ...account, password:'Test!Password12',confirmPassword:'Test!Password12', full_name: 'New User', email: 'new@example.org' }, 202);
  assert.equal(inserts, 0);
  await post('verify-otp', { ...signup, code }, 201);
  assert.equal(inserts, 1);
  const first = await post('google-login', {email:'first@example.org'}, 202);
  const signedIn = await post('verify-otp', { ...first, code }, 200);
  assert.equal(signedIn.user.email, 'first@example.org');
  assert.equal(inserts, 2);
  db.getPool.mock.mockImplementation(async () => ({
    query: async sql => {
      if (/guests/i.test(sql)) guestQueries++;
      return [[account]];
    }
  }));
  const returning = await post('google-login', {email:account.email}, 202);
  const existing = await post('verify-otp', { ...returning, code }, 200);
  assert.equal(existing.user.id, account.id);
  assert.equal(guestQueries, 0);

  const profile = {...account, email:'before@example.org', first_login_at:'2026-01-01'};
  let moved;
  const connection = {
    beginTransaction(){}, commit(){}, rollback(){}, release(){},
    async query(sql, params) {
      if (sql.includes('id <>')) return [params.includes('taken') ? [{id:8}] : []];
      if (sql.startsWith('UPDATE users SET username')) [profile.username,profile.email,profile.password] = params;
      if (sql.startsWith('UPDATE guests')) moved = params;
      return [[{...profile}]];
    }
  };
  db.getPool.mock.mockImplementation(async () => ({query:connection.query,getConnection:async()=>connection}));
  const edit = {id:profile.id,username:'updated',email:'after@example.org',newPassword:'New!Password12',confirmPassword:'New!Password12'};
  await post('account',{...edit,currentPassword:'wrong'},403);
  await post('account',{...edit,email:profile.email,currentPassword:'secret',username:'taken'},409);
  const oldAddress = await post('account',edit,202);
  const newAddress = await post('verify-otp',{...oldAddress,code},202);
  assert.equal(profile.username,account.username);
  const saved = await post('verify-otp',{...newAddress,code},200);
  assert.equal(saved.user.username,edit.username);
  assert.equal(saved.user.password,undefined);
  assert.deepEqual(moved,['after@example.org','before@example.org']);
  assert.notEqual(profile.password,edit.newPassword);
  await post('login',{username:edit.username,password:'secret'},401);
  await post('login',{username:edit.username,password:edit.newPassword},200);
  await post('account',{...edit,currentPassword:edit.newPassword,username:'another',newPassword:''},200);
});
