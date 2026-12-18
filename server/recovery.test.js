const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const db = require('./db/mysql');
const mail = require('nodemailer');

test('five password failures, OTP pause, single-use password reset and safe notice', async t => {
  const pool = await db.getPool();
  const c = await pool.getConnection();
  t.after(async()=>{ c.release(); await pool.end(); });
  await c.query('CREATE TEMPORARY TABLE recovery_test LIKE users');
  await c.query(`INSERT INTO recovery_test (id,username,email,full_name,role,password,first_login_at)
    VALUES (1,'fixture','fixture@example.org','Example','user','OldFixture!234',NOW())`);
  t.mock.method(db,'getPool',async()=>({query:(sql,args)=>c.query(sql.replace(/\busers\b/g,'recovery_test'),args)}));
  const app = express();
  app.use(express.json(),require('./routes/auth'));
  const server = app.listen(0,'127.0.0.1');
  await require('node:events').once(server,'listening');
  t.after(()=>server.close());
  const sent = [];
  process.env.GMAIL_USER='test@example.org';
  process.env.GMAIL_APP_PASSWORD='mock';
  t.mock.method(mail,'createTransport',()=>({sendMail:async message=>sent.push(message)}));
  let time = Date.now();
  t.mock.method(Date,'now',()=>time);
  async function post(path,body,status) {
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/'+path,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const result=await res.json();
    assert.equal(res.status,status,result.error);
    return result;
  }
  const login={username:'fixture',password:'OldFixture!234'};
  for(let i=1;i<=5;i++) await post('login',{...login,password:'bad'},i===5?429:401);
  assert.equal((await post('login',login,429)).code,'OTP_REQUIRED');
  const start = status=>post('forgot-password',{identifier:'fixture'},status);
  let challenge=await start(202);
  for(let i=1;i<=5;i++) {
    if(i===3){time+=31000;challenge=await start(202);}
    await post('verify-otp',{...challenge,code:'000000'},i===5?429:401);
  }
  await start(429);
  time+=901000;
  challenge=await start(202);
  const code=sent.at(-1).text.match(/[0-9]{6}/)[0];
  const {resetToken}=await post('verify-otp',{...challenge,code},200);
  await post('verify-otp',{...challenge,code},410);
  const change={resetToken,newPassword:'Fixture!New987',confirmPassword:'Fixture!New987'};
  await post('reset-password',{...change,confirmPassword:'wrong'},400);
  await post('reset-password',{...change,newPassword:'weak',confirmPassword:'weak'},400);
  await post('reset-password',change,200);
  await post('reset-password',change,410);
  assert.match(sent.at(-1).subject,/password changed/);
  assert.ok(!JSON.stringify(sent).includes(change.newPassword) && !JSON.stringify(sent).includes(login.password));
  await post('login',login,401);
  await post('login',{...login,password:change.newPassword},200);
  const last=await start(202);
  const verified=await post('verify-otp',{...last,code:sent.at(-1).text.match(/[0-9]{6}/)[0]},200);
  time+=301000;
  await post('reset-password',{...change,resetToken:verified.resetToken},410);
});
