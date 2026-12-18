const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const db = require('./db/mysql');
const {hashPassword} = require('./utils/password');

test('master uses only ID and password, with a timed lock after five failures', async t=>{
  const pool = await db.getPool();
  const c = await pool.getConnection();
  t.after(async()=>{c.release(); await pool.end();});
  const [[state]] = await c.query("SELECT password LIKE 'scrypt$%' AS hashed FROM users WHERE username='admin' AND role='admin'");
  assert.equal(state.hashed,1);
  await c.query('CREATE TEMPORARY TABLE master_fixture LIKE users');
  const password = require('node:crypto').randomUUID();
  await c.query("INSERT INTO master_fixture(username,full_name,password,role) VALUES ('admin','Test master',?,'admin')",[await hashPassword(password)]);
  t.mock.method(db,'getPool',async()=>({query:(sql,args)=>c.query(sql.replace(/\busers\b/g,'master_fixture'),args)}));
  const app=express();
  app.use(express.json(),require('./routes/auth'));
  const server=app.listen(0,'127.0.0.1');
  await require('events').once(server,'listening');
  t.after(()=>server.close());
  async function post(route,body,status) {
    const result=await fetch('http://127.0.0.1:'+server.address().port+'/'+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    assert.equal(result.status,status);
    return result.json();
  }
  const login={username:'admin',password};
  const result=await post('login',login,200);
  assert.ok(result.user.deskToken && !result.challengeId);
  await post('forgot-password',{identifier:'admin'},403);
  for(let i=1;i<=5;i++)await post('login',{username:'admin',password:'incorrect'},i===5?429:401);
  assert.equal((await post('login',login,429)).code,'MASTER_PAUSED');
  await c.query('UPDATE master_fixture SET master_locked_until=NOW()-INTERVAL 1 SECOND');
  await post('login',login,200);
  await c.query('UPDATE master_fixture SET is_active=0');
  await post('login',login,403);
});
