const test=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const db=require('./db/mysql');

test('guest submission and administrator UPI lock', async t=>{
  const pool=await db.getPool();
  const c=await pool.getConnection();
  t.after(async()=>{c.release(); await pool.end();});
  for(const name of ['upi_payments','users','guests','settings','bookings']){
    await c.query('CREATE TEMPORARY TABLE test_'+name+' LIKE '+name);
  }
  const query=(sql,params)=>c.query(sql.replace(/\b(upi_payments|users|guests|settings|bookings)\b/g,'test_$1'),params);
  await query("INSERT INTO users(id,username,full_name,email,password,role) VALUES (1,'test1','Guest','test@example.org','test','user'),(2,'test2','Manager','manager@example.org','test','admin')");
  await query("INSERT INTO guests(id,full_name,email,phone,aadhar_number) VALUES(1,'Guest','test@example.org','123','test')");
  await query(`INSERT INTO bookings(id,booking_id,room_id,guest_id,check_in_date,check_out_date,base_amount,cgst_amount,sgst_amount,total_amount,payment_group)
    VALUES(1,'a',1,1,'2030-01-01','2030-01-02',100,2.5,2.5,105,'group1'),(2,'b',2,1,'2030-01-01','2030-01-02',100,2.5,2.5,105,'group1')`);
  t.mock.method(db,'getPool',async()=>({query,getConnection:async()=>({query,beginTransaction:()=>c.beginTransaction(),commit:()=>c.commit(),rollback:()=>c.rollback(),release(){}})}));
  const {issueSession}=require('./utils/discount');
  const guest=issueSession({id:1}),admin=issueSession({id:2});
  const app=express();
  app.use(express.json(),require('./routes/payments'));
  const server=app.listen(0,'127.0.0.1');
  await require('events').once(server,'listening');
  t.after(()=>server.close());
  async function request(token,route,body,status=200){
    const res=await fetch('http://127.0.0.1:'+server.address().port+route+'group1',{
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const text=await res.text();
    assert.equal(res.status,status,text.slice(0,120));
    if(res.ok)return JSON.parse(text);
  }
  const demo=await request(guest,'/');
  assert.ok(demo.demo && demo.qr && !demo.link);
  await request(guest,'/',{amount:210,receiver:'sample@demo'},409);
  await request(guest,'/admin/',undefined,403);
  await query("INSERT INTO settings(key_name,value_text) VALUES ('upi_id','fixture@test'),('upi_name','Test Lodge')");
  const pending=await request(guest,'/');
  assert.equal(new URL(pending.link).searchParams.get('am'),'210.00');
  const details={amount:210,receiver:'fixture@test',sender_name:'Test Guest',sender_upi:'guest@test',utr:'123456789012'};
  await request(guest,'/',details);
  assert.equal((await request(guest,'/')).proof,undefined);
  assert.equal((await request(admin,'/admin/')).proof.sender_name,'Test Guest');
  await request(guest,'/',details,409);
  const action={action:'verify',amount:210,utr:details.utr};
  await request(admin,'/admin/',action,400);
  const [[before]]=await query('SELECT SUM(advance_paid) paid FROM bookings');
  assert.equal(+before.paid,0);
  await request(admin,'/admin/',{...action,received:true});
  const [[after]]=await query('SELECT SUM(advance_paid) paid,SUM(admin_confirmed) locked FROM bookings');
  assert.equal(+after.paid,210);
  assert.equal(+after.locked,2);
  await request(admin,'/admin/',{...action,received:true},409);
});
