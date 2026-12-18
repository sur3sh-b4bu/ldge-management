const test = require('node:test');
const assert = require('node:assert/strict');
const { ledger, validDate } = require('./routes/daybook');
const { getPool } = require('./db/mysql');

test('day book dates', () => {
  assert.ok(validDate('2024-02-29'));
  assert.ok(!validDate('2026-02-29'));
  assert.ok(!validDate(''));
});

test('daily movements and balance carry forward in MySQL', async () => {
  const pool = await getPool();
  try {
    // Substitute read-only fixture rows for the lodge tables.
    const fixtures = { query(sql, args) {
      return pool.query(sql.replace('WITH movements AS', `WITH
        bookings AS (
          SELECT NULL payment_group, NULL admin_confirmed_at, 'A' booking_id, 'online' source, 1 room_id, '2026-01-01' created_at,
            100.25 advance_paid, 0 is_deleted, 'cancelled' status, '2026-01-02' cancelled_at, 80 refund_amount
          UNION ALL SELECT NULL,NULL,'B','front_desk',1,'2026-01-02',45.5,0,'confirmed',NULL,0
          UNION ALL SELECT NULL,NULL,'C','front_desk',1,'2026-01-02',12,1,'confirmed',NULL,0
        ),
        expenses AS (
          SELECT '2026-01-02' expense_date, '2026-01-02' created_at, 1 id, 'Soap' title,
            'Stock' category,'Cash' payment_method,NULL room_id,5.25 amount,0 is_deleted
          UNION ALL SELECT '2026-01-02','2026-01-02',2,'Other','Stock','Cash',NULL,100,1
        ),
        rooms AS (SELECT 1 id, '101' room_number),
        movements AS`), args);
    }};
    const day = await ledger(fixtures,'2026-01-02');
    assert.equal(day.entries.length,3);
    assert.equal(day.opening,100.25);
    assert.equal(day.receipts,45.5);
    assert.equal(day.refunds,80);
    assert.equal(day.expenses,5.25);
    assert.equal(day.net,-39.75);
    assert.equal(day.closing,60.5);
    const next = await ledger(fixtures,'2026-01-03');
    assert.equal(next.entries.length,0);
    assert.equal(next.opening, day.closing);
    assert.equal(next.closing,day.closing);
  } finally { await pool.end(); }
});
