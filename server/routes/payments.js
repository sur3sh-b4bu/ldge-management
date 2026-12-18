const router = require('express').Router();
const { getPool } = require('../db/mysql');
const { currentSession, requireAccountAdmin } = require('../utils/discount');

const validUpi = value => typeof value === 'string' && value.length <= 100 && /^[a-z0-9._-]{2,}@[a-z0-9.-]{2,}$/i.test(value);
function fail(error, status = 409) {
  throw Object.assign(new Error(error), {status});
}
async function payment(req, res) {
  const session = currentSession(req);
  if (!session) return res.status(401).json({error:'Sign in again to access payments.'});
  let conn;
  try {
    const db = await getPool();
    conn = await db.getConnection();
    await conn.beginTransaction();
    const [rooms] = await conn.query(`SELECT b.id,b.booking_id,b.total_amount,b.admin_confirmed,b.status,b.is_deleted,
      g.email,g.full_name FROM bookings b JOIN guests g ON g.id=b.guest_id
      WHERE b.payment_group=? ORDER BY b.id FOR UPDATE`, [req.params.group]);
    if (!rooms.length) fail('Reservation unavailable.',404);
    if (!req.admin) {
      const [[user]] = await conn.query('SELECT email FROM users WHERE id=? AND is_active=1 AND COALESCE(is_deleted,0)=0',[session.id]);
      if (!user?.email || rooms.some(r=>r.email?.toLowerCase() !== user.email.toLowerCase())) fail('Sign in with the booking email.',403);
    }
    const active = rooms.filter(r=>!r.is_deleted && ['confirmed','checked_in'].includes(r.status));
    if (!active.length) fail('No active rooms to pay for.');
    const amount = active.reduce((sum,r)=>sum+Math.round(Number(r.total_amount)*100),0)/100;
    const [[proof]] = await conn.query('SELECT * FROM upi_payments WHERE payment_group=? FOR UPDATE',[req.params.group]);
    const [settings] = await conn.query("SELECT key_name,value_text FROM settings WHERE key_name IN ('upi_id','upi_name')");
    const receiver = Object.fromEntries(settings.map(r=>[r.key_name,r.value_text]));
    const locked = active.every(r=>r.admin_confirmed);
    const data = {amount, references:active.map(r=>r.booking_id), guest:active[0].full_name, locked,
      submitted:!!proof, receiver, proof:req.admin ? proof : undefined};
    if (!req.admin && !locked && !proof && !receiver.upi_id) {
      data.demo = true;
      data.receiver = {upi_name:'Sample Lodge', upi_id:'sample@demo'};
      data.qr = await require('qrcode').toDataURL('DEMO ONLY - No payment', {width:220});
    }
    if (!req.admin && !proof && !locked && validUpi(receiver.upi_id) && receiver.upi_name) {
      const params = new URLSearchParams({pa:receiver.upi_id,pn:receiver.upi_name,am:amount.toFixed(2),cu:'INR',tn:active[0].booking_id});
      data.link = 'upi://pay?' + params.toString().replaceAll('+','%20');
      data.qr = await require('qrcode').toDataURL(data.link,{width:220});
    }
    if (req.method === 'POST') {
      if (active.some(r=>r.admin_confirmed)) fail('This reservation is already locked.');
      const {sender_name, sender_upi, utr, action} = req.body;
      if (!req.admin) {
        if (proof) fail('Payment already submitted. Do not pay twice.');
        if (!validUpi(receiver.upi_id) || receiver.upi_id !== req.body.receiver || amount !== req.body.amount)
          fail('Payment details changed. Contact the lodge before paying again.');
        if (typeof sender_name !== 'string' || !sender_name.trim() || sender_name.length > 100 ||
            !validUpi(sender_upi) || typeof utr !== 'string' || !/^[a-z0-9]{8,40}$/i.test(utr))
          fail('Enter the sender name, UPI ID and transaction reference.',400);
        await conn.query(`INSERT INTO upi_payments (payment_group,sender_name,sender_upi,receiver_upi,utr,amount)
          VALUES (?,?,?,?,?,?)`, [req.params.group,sender_name.trim(),sender_upi.toLowerCase(),receiver.upi_id,utr.toUpperCase(),amount]);
        data.submitted = true;
      } else {
        if (req.body.amount !== amount || (proof?.utr || null) !== (utr || null)) fail('Refresh payment details before reviewing.');
        if (action === 'reject' && proof) {
          await conn.query('DELETE FROM upi_payments WHERE payment_group=? AND verified_at IS NULL',[req.params.group]);
          data.submitted = false;
          delete data.proof;
        } else {
          if (req.body.received !== true || action !== (proof ? 'verify' : 'desk')) fail('Confirm receipt of the full amount first.',400);
          if (proof && Number(proof.amount) !== amount) fail('Reservation amount changed. Reconcile the transfer first.');
          if (proof) await conn.query('UPDATE upi_payments SET verified_at=NOW() WHERE payment_group=?',[req.params.group]);
          await conn.query(`UPDATE bookings SET admin_confirmed=1, admin_confirmed_at=NOW(), admin_confirmed_by=?,
            admin_seen=1,advance_paid=total_amount WHERE id IN (?)`,[req.admin.full_name,active.map(r=>r.id)]);
          data.locked = true;
        }
      }
    }
    await conn.commit();
    res.set('Cache-Control','no-store').json(data);
  } catch (err) {
    if (conn) await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({error:'Transaction reference already submitted. Contact the lodge.'});
    res.status(err.status || 500).json({error:err.status ? err.message : 'Payment review unavailable.'});
  } finally {
    conn?.release();
  }
}

router.route('/admin/:group').all(requireAccountAdmin).get(payment).post(payment);
router.route('/:group').get(payment).post(payment);
module.exports = router;
module.exports.validUpi = validUpi;
