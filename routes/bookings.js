const { validateDiscount, insertBooking, readDiscount } = require('../utils/discount');
const express = require('express');
const router = express.Router();
const { getPool } = require('../db/mysql');
const { requireAdmin } = require('../middleware/auth');
const { calculateCancellationPolicy } = require('../utils/cancellation');

function generateBookingId() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `BK-${dateStr}-${rand}`;
}

router.get('/:id/discount', readDiscount);

// GET / - list bookings with filters
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const { status, guest_id, room_id, date } = req.query;
    let sql = `
      SELECT b.*, EXISTS(SELECT 1 FROM upi_payments p WHERE p.payment_group=b.payment_group) AS upi_submitted, EXISTS(SELECT 1 FROM discount_requests d WHERE d.booking_id = b.id) AS has_discount_request, g.full_name as guest_name, g.phone as guest_phone,
             r.room_number, r.room_type, r.floor, r.is_ac
      FROM bookings b
      LEFT JOIN guests g ON b.guest_id = g.id
      LEFT JOIN rooms r ON b.room_id = r.id
      WHERE (b.is_deleted = 0 OR b.is_deleted IS NULL)
    `;
    const params = [];

    if (status) {
      sql += ' AND b.status = ?';
      params.push(status);
    }
    if (guest_id) {
      sql += ' AND b.guest_id = ?';
      params.push(parseInt(guest_id));
    }
    if (room_id) {
      sql += ' AND b.room_id = ?';
      params.push(parseInt(room_id));
    }
    if (date) {
      sql += ' AND ? BETWEEN b.check_in_date AND b.check_out_date';
      params.push(date);
    }

    sql += ' ORDER BY b.created_at DESC';
    const [bookings] = await pool.query(sql, params);
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /notifications - Live new booking notifications & unread count for Admin Top Bar
router.get('/notifications', async (req, res) => {
  try {
    const pool = await getPool();
    const [unreadRows] = await pool.query(
      'SELECT COUNT(*) as cnt FROM bookings WHERE (is_deleted = 0 OR is_deleted IS NULL) AND admin_seen = 0'
    );
    const [items] = await pool.query(`
      SELECT b.id, b.booking_id, b.check_in_date, b.check_out_date, b.total_amount,
             b.status, b.source, b.admin_confirmed, b.admin_seen, b.created_at,
             g.full_name as guest_name, g.phone as guest_phone,
             r.room_number, r.room_type
      FROM bookings b
      LEFT JOIN guests g ON b.guest_id = g.id
      LEFT JOIN rooms r ON b.room_id = r.id
      WHERE (b.is_deleted = 0 OR b.is_deleted IS NULL)
      ORDER BY b.created_at DESC, b.id DESC
      LIMIT 15
    `);
    res.json({
      unreadCount: unreadRows[0]?.cnt || 0,
      items
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /notifications/mark-read - Mark one or all booking notifications as seen by Admin
router.post('/notifications/mark-read', async (req, res) => {
  try {
    const pool = await getPool();
    const { id } = req.body || {};
    if (id) {
      await pool.query('UPDATE bookings SET admin_seen = 1 WHERE id = ?', [id]);
    } else {
      await pool.query('UPDATE bookings SET admin_seen = 1 WHERE admin_seen = 0');
    }
    res.json({ message: 'Notifications marked as seen' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /:id - get booking by id
router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    const [bookings] = await pool.query(`
      SELECT b.*, g.full_name as guest_name, g.phone as guest_phone, g.aadhar_number, g.email,
             r.room_number, r.room_type, r.floor, r.is_ac
      FROM bookings b
      LEFT JOIN guests g ON b.guest_id = g.id
      LEFT JOIN rooms r ON b.room_id = r.id
      WHERE b.id = ?
    `, [req.params.id]);

    if (bookings.length === 0) return res.status(404).json({ error: 'Booking not found' });
    res.json(bookings[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST / - create booking
router.post('/', validateDiscount, async (req, res) => {
  try {
    const pool = await getPool();
    const {
      guest_id, room_id, check_in_date, check_out_date,
      num_guests, total_amount, advance_paid, has_extra_bed,
      purpose_of_visit, id_proof_type, notes, check_in_now
    } = req.body;

    if (!guest_id || !room_id || !check_in_date || !check_out_date) {
      return res.status(400).json({ error: 'guest_id, room_id, check_in_date, and check_out_date are required' });
    }

    if (check_out_date <= check_in_date) {
      return res.status(400).json({ error: 'Check-out date must be strictly after Check-in date' });
    }

    const [rooms] = await pool.query('SELECT * FROM rooms WHERE id = ?', [room_id]);
    if (rooms.length === 0) return res.status(404).json({ error: 'Room not found' });
    const room = rooms[0];

    const requestedGuests = parseInt(num_guests || 1, 10);
    const maxBase = parseInt(room.max_occupancy || 2, 10);
    const allowedMax = maxBase + (has_extra_bed ? 1 : 0);
    if (isNaN(requestedGuests) || requestedGuests < 1) {
      return res.status(400).json({ error: 'Number of persons must be at least 1' });
    }
    if (requestedGuests > allowedMax) {
      return res.status(400).json({
        error: has_extra_bed
          ? `Room ${room.room_number} allows maximum ${allowedMax} person(s) with Extra Bed.`
          : `Room ${room.room_number} allows maximum ${maxBase} person(s) (${maxBase + 1} with Extra Bed). Enable Extra Bed or reduce persons.`
      });
    }

    const [conflicts] = await pool.query(`
      SELECT booking_id, check_in_date, check_out_date FROM bookings
      WHERE room_id = ?
        AND (is_deleted = 0 OR is_deleted IS NULL)
        AND status IN ('confirmed', 'checked_in')
        AND check_in_date < ? AND check_out_date > ?
      ORDER BY check_in_date ASC
    `, [room_id, check_out_date, check_in_date]);

    if (conflicts.length > 0) {
      const c = conflicts[0];
      const startStr = String(c.check_in_date).slice(0, 10);
      const endStr = String(c.check_out_date).slice(0, 10);
      return res.status(409).json({
        error: `Room ${room.room_number} is already booked from ${startStr} to ${endStr} (${c.booking_id}). Choose another date outside this booking.`,
        conflict: { booking_id: c.booking_id, check_in_date: startStr, check_out_date: endStr }
      });
    }

    const d1 = new Date(check_in_date).getTime();
    const d2 = new Date(check_out_date).getTime();
    const nights = Math.max(1, Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24)));

    const basePrice = parseFloat(room.price_per_night);
    const extraBedPrice = 400.00;
    const baseAmount = basePrice * nights;
    const extraBedCharge = has_extra_bed ? (extraBedPrice * nights) : 0;
    const subtotal = baseAmount + extraBedCharge;

    const cgstRate = parseFloat(room.cgst_rate || 2.5);
    const sgstRate = parseFloat(room.sgst_rate || 2.5);
    const cgstAmount = Math.round((subtotal * (cgstRate / 100)) * 100) / 100;
    const sgstAmount = Math.round((subtotal * (sgstRate / 100)) * 100) / 100;
    const calculatedTotal = total_amount ? parseFloat(total_amount) : (subtotal + cgstAmount + sgstAmount);

    const booking_id = generateBookingId();
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const bookingStatus = check_in_now ? 'checked_in' : 'confirmed';
    const actual_check_in = check_in_now ? now : null;
    const lockByAdmin = req.body.admin_confirmed !== false ? 1 : 0;

    const [result] = await insertBooking(pool, req.discount, `
      INSERT INTO bookings (
        booking_id, guest_id, room_id, check_in_date, check_out_date,
        actual_check_in, num_guests, has_extra_bed, extra_bed_charge,
        base_amount, cgst_amount, sgst_amount, total_amount, advance_paid,
        status, source, purpose_of_visit, id_proof_type, notes,
        admin_confirmed, admin_confirmed_at, admin_confirmed_by, admin_seen
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'front_desk', ?, ?, ?, ?, ?, ?, 1)
    `, [
      booking_id, guest_id, room_id, check_in_date, check_out_date,
      actual_check_in, parseInt(num_guests || 1), has_extra_bed ? 1 : 0, extraBedCharge,
      baseAmount, cgstAmount, sgstAmount, calculatedTotal, parseFloat(advance_paid || 0),
      bookingStatus, purpose_of_visit || null, id_proof_type || 'Aadhar', notes || null,
      lockByAdmin, lockByAdmin ? now : null, lockByAdmin ? 'Administrator' : null
    ]);

    if (check_in_now) {
      await pool.query("UPDATE rooms SET status = 'occupied' WHERE id = ?", [room_id]);
    }

    const [created] = await pool.query(`
      SELECT b.*, g.full_name as guest_name, g.phone as guest_phone,
             r.room_number, r.room_type, r.is_ac
      FROM bookings b
      LEFT JOIN guests g ON b.guest_id = g.id
      LEFT JOIN rooms r ON b.room_id = r.id
      WHERE b.id = ?
    `, [result.insertId]);

    res.status(201).json(created[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/check-in
router.post('/:id/check-in', async (req, res) => {
  try {
    const pool = await getPool();
    const [bookings] = await pool.query('SELECT * FROM bookings WHERE id = ?', [req.params.id]);
    if (bookings.length === 0) return res.status(404).json({ error: 'Booking not found' });
    const booking = bookings[0];

    if (booking.payment_group && !booking.admin_confirmed) return res.status(409).json({error:'Verify payment before check-in.'});
    if (booking.status !== 'confirmed') {
      return res.status(400).json({ error: `Cannot check in a booking with status: ${booking.status}` });
    }

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await pool.query(`
      UPDATE bookings SET actual_check_in = ?, status = 'checked_in' WHERE id = ?
    `, [now, req.params.id]);

    await pool.query("UPDATE rooms SET status = 'occupied' WHERE id = ?", [booking.room_id]);

    const [updated] = await pool.query(`
      SELECT b.*, g.full_name as guest_name, g.phone as guest_phone,
             r.room_number, r.room_type
      FROM bookings b
      LEFT JOIN guests g ON b.guest_id = g.id
      LEFT JOIN rooms r ON b.room_id = r.id
      WHERE b.id = ?
    `, [req.params.id]);

    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/check-out
router.post('/:id/check-out', async (req, res) => {
  try {
    const pool = await getPool();
    const [bookings] = await pool.query('SELECT * FROM bookings WHERE id = ?', [req.params.id]);
    if (bookings.length === 0) return res.status(404).json({ error: 'Booking not found' });
    const booking = bookings[0];

    if (booking.status !== 'checked_in') {
      return res.status(400).json({ error: `Cannot check out a booking with status: ${booking.status}` });
    }

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await pool.query(`
      UPDATE bookings SET actual_check_out = ?, status = 'checked_out' WHERE id = ?
    `, [now, req.params.id]);

    await pool.query("UPDATE rooms SET status = 'vacant' WHERE id = ?", [booking.room_id]);

    const [updated] = await pool.query(`
      SELECT b.*, g.full_name as guest_name, g.phone as guest_phone,
             r.room_number, r.room_type
      FROM bookings b
      LEFT JOIN guests g ON b.guest_id = g.id
      LEFT JOIN rooms r ON b.room_id = r.id
      WHERE b.id = ?
    `, [req.params.id]);

    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/admin-confirm - Confirm & Lock booking from Admin side (Never Cancel)
router.post('/:id/admin-confirm', require('../utils/discount').requireAccountAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [bookings] = await pool.query('SELECT * FROM bookings WHERE id = ?', [req.params.id]);
    if (bookings.length === 0) return res.status(404).json({ error: 'Booking not found' });
    const booking = bookings[0];
    if (booking.status === 'cancelled' || booking.status === 'checked_out') {
      return res.status(400).json({ error: `Cannot confirm & lock a ${booking.status} reservation.` });
    }

    if (booking.payment_group) return res.status(409).json({error:'Review payment before locking.'});
    const adminName = req.admin.full_name;
    await pool.query(
      'UPDATE bookings SET admin_confirmed = 1, admin_confirmed_at = NOW(), admin_confirmed_by = ?, admin_seen = 1 WHERE id = ?',
      [adminName, req.params.id]
    );
    res.json({ message: `Reservation ${booking.booking_id} confirmed & locked by Admin (Non-Cancellable).`, admin_confirmed: 1 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /:id/cancel-preview - Preview cancellation lock & partial refund calculation
router.get('/:id/cancel-preview', async (req, res) => {
  try {
    const pool = await getPool();
    const [bookings] = await pool.query('SELECT * FROM bookings WHERE id = ?', [req.params.id]);
    if (bookings.length === 0) return res.status(404).json({ error: 'Booking not found' });
    res.json(calculateCancellationPolicy(bookings[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/cancel - Cancel with non-full refund policy; blocked if Admin-confirmed
router.post('/:id/cancel', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [bookings] = await pool.query('SELECT * FROM bookings WHERE id = ?', [req.params.id]);
    if (bookings.length === 0) return res.status(404).json({ error: 'Booking not found' });
    const booking = bookings[0];

    const policy = calculateCancellationPolicy(booking);
    if (!policy.can_cancel) {
      return res.status(403).json({ error: policy.lock_reason, policy });
    }

    const reason = (req.body && req.body.reason) ? String(req.body.reason).slice(0, 255) : 'Cancelled before Admin lock';
    const [cancelled] = await pool.query(`
      UPDATE bookings SET
        status = 'cancelled',
        cancelled_at = NOW(),
        cancelled_by = 'Administrator',
        cancellation_reason = ?,
        cancellation_fee = ?,
        refund_amount = ?,
        refund_percent = ?,
        admin_seen = 1
      WHERE id = ? AND COALESCE(admin_confirmed,0)=0 AND status IN ('confirmed','checked_in')
        AND NOT EXISTS (SELECT 1 FROM upi_payments p WHERE p.payment_group=bookings.payment_group)
    `, [reason, policy.cancellation_fee, policy.refund_amount, policy.refund_percent, req.params.id]);
    if (!cancelled.affectedRows) return res.status(409).json({error:'Payment under review or reservation locked. Contact the lodge.'});

    if (booking.status === 'checked_in') {
      await pool.query("UPDATE rooms SET status = 'vacant' WHERE id = ?", [booking.room_id]);
    }

    res.json({
      message: `Booking cancelled. Cancellation fee retained: ₹${policy.cancellation_fee}. Refundable: ₹${policy.refund_amount} (${policy.refund_percent}%).`,
      policy
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/trash - Soft delete to Recycle Bin (Admin Only)
router.post('/:id/trash', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.query('UPDATE bookings SET is_deleted = 1, deleted_at = NOW() WHERE id = ?', [req.params.id]);
    res.json({ message: 'Reservation moved to Recycle Bin' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/restore (Admin Only)
router.post('/:id/restore', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.query('UPDATE bookings SET is_deleted = 0, deleted_at = NULL WHERE id = ?', [req.params.id]);
    res.json({ message: 'Reservation restored from Recycle Bin' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
