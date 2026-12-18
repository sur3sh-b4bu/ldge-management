const express = require('express');
const router = express.Router();
const { getPool } = require('../db/mysql');

function safeParseAmenities(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// GET /api/dashboard/stats
router.get('/stats', async (req, res) => {
  try {
    const pool = await getPool();
    const today = new Date().toISOString().slice(0, 10);

    const [totalRoomsRes] = await pool.query('SELECT COUNT(*) as count FROM rooms WHERE (is_deleted = 0 OR is_deleted IS NULL)');
    const totalRooms = totalRoomsRes[0].count;

    const [activeRoomsRes] = await pool.query('SELECT COUNT(*) as count FROM rooms WHERE is_active = 1 AND (is_deleted = 0 OR is_deleted IS NULL)');
    const activeRooms = activeRoomsRes[0].count;

    const [occupiedRes] = await pool.query("SELECT COUNT(*) as count FROM rooms WHERE status = 'occupied' AND is_active = 1 AND (is_deleted = 0 OR is_deleted IS NULL)");
    const occupiedRooms = occupiedRes[0].count;

    const [vacantRes] = await pool.query("SELECT COUNT(*) as count FROM rooms WHERE status = 'vacant' AND is_active = 1 AND (is_deleted = 0 OR is_deleted IS NULL)");
    const vacantRooms = vacantRes[0].count;

    const [maintRes] = await pool.query("SELECT COUNT(*) as count FROM rooms WHERE status = 'maintenance' AND (is_deleted = 0 OR is_deleted IS NULL)");
    const maintenanceRooms = maintRes[0].count;

    const [checkInRes] = await pool.query("SELECT COUNT(*) as count FROM bookings WHERE status = 'checked_in' AND (is_deleted = 0 OR is_deleted IS NULL)");
    const todayCheckIns = checkInRes[0].count;

    const [checkOutRes] = await pool.query("SELECT COUNT(*) as count FROM bookings WHERE DATE(actual_check_out) = ? AND status = 'checked_out' AND (is_deleted = 0 OR is_deleted IS NULL)", [today]);
    const todayCheckOuts = checkOutRes[0].count;

    const [guestRes] = await pool.query('SELECT COUNT(*) as count FROM guests WHERE (is_deleted = 0 OR is_deleted IS NULL)');
    const totalGuests = guestRes[0].count;

    const [revRes] = await pool.query("SELECT COALESCE(SUM(CASE WHEN status = 'cancelled' THEN COALESCE(cancellation_fee, 0) ELSE total_amount END), 0) as total FROM bookings WHERE (is_deleted = 0 OR is_deleted IS NULL)");
    const totalRevenue = parseFloat(revRes[0].total || 0);

    const occupancyRate = activeRooms > 0 ? Math.round((occupiedRooms / activeRooms) * 100) : 0;

    res.json({
      totalRooms,
      activeRooms,
      occupiedRooms,
      vacantRooms,
      maintenanceRooms,
      todayCheckIns,
      todayCheckOuts,
      totalGuests,
      totalRevenue,
      occupancyRate
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/dashboard/room-overview
router.get('/room-overview', async (req, res) => {
  try {
    const pool = await getPool();
    const [rooms] = await pool.query(`
      SELECT r.*,
             b.id as active_booking_id,
             b.booking_id as active_booking_ref,
             b.check_in_date as booking_check_in,
             b.check_out_date as booking_check_out,
             g.full_name as guest_name,
             g.phone as guest_phone
      FROM rooms r
      LEFT JOIN bookings b ON b.room_id = r.id AND b.status = 'checked_in' AND (b.is_deleted = 0 OR b.is_deleted IS NULL)
      LEFT JOIN guests g ON b.guest_id = g.id
      WHERE (r.is_deleted = 0 OR r.is_deleted IS NULL)
      ORDER BY r.floor ASC, LENGTH(r.room_number) ASC, r.room_number ASC
    `);

    const result = rooms.map(r => ({
      ...r,
      is_ac: r.is_ac === 1,
      price_per_night: parseFloat(r.price_per_night),
      total_price: parseFloat(r.total_price),
      amenities: safeParseAmenities(r.amenities)
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/dashboard/recent-bookings
router.get('/recent-bookings', async (req, res) => {
  try {
    const pool = await getPool();
    const [bookings] = await pool.query(`
      SELECT b.*, g.full_name as guest_name, g.phone as guest_phone,
             r.room_number, r.room_type, r.floor, r.is_ac
      FROM bookings b
      LEFT JOIN guests g ON b.guest_id = g.id
      LEFT JOIN rooms r ON b.room_id = r.id
      WHERE (b.is_deleted = 0 OR b.is_deleted IS NULL)
      ORDER BY b.created_at DESC
      LIMIT 10
    `);
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
