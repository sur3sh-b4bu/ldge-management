const router = require('express').Router();
const { getPool } = require('../db/mysql');
const { requireAccountAdmin } = require('../utils/discount');

function validDate(date) {
  if (typeof date !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return false;
  const value = new Date(date);
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

// Every entry is counted once on its recorded day. No assumed checkout payments.
async function ledger(pool, date) {
  const [rows] = await pool.query(`
    WITH movements AS (
      SELECT DATE(IF(payment_group IS NULL,created_at,admin_confirmed_at)) AS day_key,
             IF(payment_group IS NULL,created_at,admin_confirmed_at) AS recorded, 'receipt' AS kind,
             booking_id AS reference, source AS detail, room_id, advance_paid AS amount
      FROM bookings WHERE COALESCE(is_deleted,0)=0 AND advance_paid <> 0
      UNION ALL
      SELECT DATE(cancelled_at), cancelled_at, 'refund', booking_id, source, room_id, -refund_amount
      FROM bookings WHERE COALESCE(is_deleted,0)=0 AND status='cancelled' AND refund_amount > 0
      UNION ALL
      SELECT expense_date, created_at, 'expense', CONCAT('EXP-',id),
             CONCAT_WS(' • ',title,category,payment_method), room_id, -amount
      FROM expenses WHERE COALESCE(is_deleted,0)=0 AND amount <> 0
    )
    SELECT 'opening' AS kind, NULL AS reference, NULL AS detail, NULL AS room,
           COALESCE(SUM(amount),0) AS amount, NULL AS recorded
    FROM movements WHERE day_key < ?
    UNION ALL
    SELECT m.kind, m.reference, m.detail, r.room_number, m.amount, m.recorded
    FROM movements m LEFT JOIN rooms r ON r.id=m.room_id WHERE day_key=?
    ORDER BY recorded, reference, kind
  `, [date, date]);
  const totals = {opening:0, receipt:0, expense:0, refund:0};
  const entries = [];
  for (const row of rows) {
    const cents = Math.round(Number(row.amount) * 100);
    totals[row.kind] += cents;
    if (row.kind !== 'opening') entries.push({ ...row, amount: cents / 100 });
  }
  const net = totals.receipt + totals.expense + totals.refund;
  return { date, entries, opening: totals.opening / 100, receipts: totals.receipt / 100,
    expenses: -totals.expense / 100, refunds: -totals.refund / 100,
    net: net / 100, closing: (totals.opening + net) / 100 };
}

router.get('/', requireAccountAdmin, async (req, res) => {
  if (!validDate(req.query.date)) return res.status(400).json({error:'Choose a valid date.'});
  try {
    res.set('Cache-Control', 'no-store').json(await ledger(await getPool(), req.query.date));
  } catch (error) {
    console.error('Day book query failed', error.code);
    res.status(500).json({error:'Unable to load the day book.'});
  }
});
module.exports = {router, ledger, validDate};
