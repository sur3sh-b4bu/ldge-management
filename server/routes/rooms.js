const express = require('express');
const router = express.Router();
const { getPool, seed500MockRooms } = require('../db/mysql');
const { requireAdmin } = require('../middleware/auth');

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

async function ensureFloorExists(db, floorNumber, floorName) {
  const num = parseInt(floorNumber, 10);
  if (isNaN(num) || num < 1) return;
  const label = floorName ? String(floorName).trim() : `Floor ${num}`;
  await db.query(
    `INSERT INTO floors (floor_number, floor_name, is_active, is_deleted, deleted_at)
     VALUES (?, ?, 1, 0, NULL)
     ON DUPLICATE KEY UPDATE is_deleted = 0, deleted_at = NULL`,
    [num, label]
  );
}

// GET / - list all active rooms
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const { status, room_type, is_active, floor, is_ac } = req.query;
    let sql = `
      SELECT r.*, f.floor_name, COALESCE(f.is_active, 1) as floor_is_active
      FROM rooms r
      LEFT JOIN floors f ON r.floor = f.floor_number
      WHERE (r.is_deleted = 0 OR r.is_deleted IS NULL)
        AND (f.id IS NULL OR f.is_deleted = 0 OR f.is_deleted IS NULL)
    `;
    const params = [];

    if (status) {
      sql += ' AND r.status = ?';
      params.push(status);
    }
    if (room_type) {
      sql += ' AND r.room_type LIKE ?';
      params.push(`%${room_type}%`);
    }
    if (is_active !== undefined && is_active !== '') {
      sql += ' AND r.is_active = ?';
      params.push(parseInt(is_active));
    }
    if (floor) {
      sql += ' AND r.floor = ?';
      params.push(parseInt(floor));
    }
    if (is_ac !== undefined && is_ac !== '') {
      sql += ' AND r.is_ac = ?';
      params.push(parseInt(is_ac));
    }

    sql += ' ORDER BY r.floor ASC, LENGTH(r.room_number) ASC, r.room_number ASC';
    const [rooms] = await pool.query(sql, params);

    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const isAdminReq = req.headers['x-user-role'] === 'admin';

    const [activeBookings] = await pool.query(`
      SELECT b.room_id, b.booking_id, b.check_in_date, b.check_out_date, b.status,
             b.num_guests, b.total_amount, b.admin_confirmed,
             g.full_name as guest_name, g.phone as guest_phone
      FROM bookings b
      LEFT JOIN guests g ON b.guest_id = g.id
      WHERE (b.is_deleted = 0 OR b.is_deleted IS NULL)
        AND b.status IN ('confirmed', 'checked_in')
        AND (b.check_out_date >= ? OR b.status = 'checked_in')
      ORDER BY b.check_in_date ASC
    `, [today]);

    const bookingsByRoom = {};
    for (const b of activeBookings) {
      if (!bookingsByRoom[b.room_id]) bookingsByRoom[b.room_id] = [];
      bookingsByRoom[b.room_id].push({
        booking_id: b.booking_id,
        check_in_date: String(b.check_in_date).slice(0, 10),
        check_out_date: String(b.check_out_date).slice(0, 10),
        status: b.status,
        num_guests: b.num_guests || 1,
        ...(isAdminReq ? {
          guest_name: b.guest_name,
          guest_phone: b.guest_phone,
          total_amount: parseFloat(b.total_amount || 0),
          admin_confirmed: b.admin_confirmed === 1
        } : {})
      });
    }

    const parsed = rooms.map(r => {
      const bookedRanges = bookingsByRoom[r.id] || [];
      return {
        ...r,
        amenities: safeParseAmenities(r.amenities),
        is_ac: r.is_ac === 1,
        floor_is_active: r.floor_is_active === 1,
        price_per_night: parseFloat(r.price_per_night),
        total_price: parseFloat(r.total_price),
        booked_ranges: bookedRanges,
        current_booking: bookedRanges.length > 0 ? bookedRanges[0] : null
      };
    });

    res.json(parsed);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ======================== FLOOR MANAGEMENT ROUTES ========================

// GET /floors - List all non-deleted floors with live room counts
router.get('/floors', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.query(`
      INSERT IGNORE INTO floors (floor_number, floor_name, is_active, is_deleted)
      SELECT DISTINCT floor, CONCAT('Floor ', floor), 1, 0
      FROM rooms
      WHERE (is_deleted = 0 OR is_deleted IS NULL)
    `);

    const [floors] = await pool.query(`
      SELECT f.*,
             COUNT(CASE WHEN (r.is_deleted = 0 OR r.is_deleted IS NULL) THEN r.id END) as total_rooms,
             SUM(CASE WHEN (r.is_deleted = 0 OR r.is_deleted IS NULL) AND r.status = 'vacant' THEN 1 ELSE 0 END) as vacant_rooms,
             SUM(CASE WHEN (r.is_deleted = 0 OR r.is_deleted IS NULL) AND r.status = 'occupied' THEN 1 ELSE 0 END) as occupied_rooms,
             SUM(CASE WHEN (r.is_deleted = 0 OR r.is_deleted IS NULL) AND r.status = 'maintenance' THEN 1 ELSE 0 END) as maintenance_rooms,
             SUM(CASE WHEN (r.is_deleted = 0 OR r.is_deleted IS NULL) AND r.is_active = 1 THEN 1 ELSE 0 END) as active_rooms
      FROM floors f
      LEFT JOIN rooms r ON r.floor = f.floor_number
      WHERE (f.is_deleted = 0 OR f.is_deleted IS NULL)
      GROUP BY f.id
      ORDER BY f.floor_number ASC
    `);

    res.json(floors.map(fl => ({
      ...fl,
      floor_number: Number(fl.floor_number),
      is_active: fl.is_active === 1,
      total_rooms: Number(fl.total_rooms || 0),
      vacant_rooms: Number(fl.vacant_rooms || 0),
      occupied_rooms: Number(fl.occupied_rooms || 0),
      maintenance_rooms: Number(fl.maintenance_rooms || 0),
      active_rooms: Number(fl.active_rooms || 0)
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /floors - Add a new floor (and optionally generate starter rooms)
router.post('/floors', requireAdmin, async (req, res) => {
  const pool = await getPool();
  const conn = await pool.getConnection();
  try {
    const {
      floor_number,
      floor_name,
      description,
      initial_rooms_count,
      room_type,
      is_ac
    } = req.body || {};

    const floorNum = parseInt(floor_number, 10);
    if (isNaN(floorNum) || floorNum < 1 || floorNum > 99) {
      conn.release();
      return res.status(400).json({ error: 'Floor number must be between 1 and 99.' });
    }

    const label = floor_name && String(floor_name).trim() ? String(floor_name).trim() : `Floor ${floorNum}`;
    const desc = description ? String(description).trim() : null;

    await conn.beginTransaction();

    const [existing] = await conn.query('SELECT * FROM floors WHERE floor_number = ? FOR UPDATE', [floorNum]);
    let floorId;
    let wasRestored = false;

    if (existing.length > 0) {
      if (!existing[0].is_deleted) {
        await conn.rollback();
        conn.release();
        return res.status(409).json({ error: `Floor ${floorNum} (${existing[0].floor_name}) already exists.` });
      }
      await conn.query(
        'UPDATE floors SET floor_name = ?, description = ?, is_active = 1, is_deleted = 0, deleted_at = NULL WHERE id = ?',
        [label, desc, existing[0].id]
      );
      floorId = existing[0].id;
      wasRestored = true;
    } else {
      const [ins] = await conn.query(
        'INSERT INTO floors (floor_number, floor_name, description, is_active, is_deleted) VALUES (?, ?, ?, 1, 0)',
        [floorNum, label, desc]
      );
      floorId = ins.insertId;
    }

    const roomCount = Math.min(100, Math.max(0, parseInt(initial_rooms_count || '0', 10) || 0));
    let createdRooms = 0;

    if (roomCount > 0) {
      const selectedType = room_type ? String(room_type).trim() : 'Double Room';
      const acFlag = is_ac === undefined ? 1 : (is_ac ? 1 : 0);

      const [typeRows] = await conn.query(
        'SELECT * FROM room_types WHERE is_deleted = 0 AND (LOWER(name) = LOWER(?) OR LOWER(?) LIKE CONCAT(LOWER(name), "%")) LIMIT 1',
        [selectedType, selectedType]
      );

      let basePrice = acFlag ? 2300 : 1600;
      let maxOcc = selectedType.toLowerCase().includes('single') ? 1 : 2;
      let amenitiesArr = acFlag ? ['AC', 'WiFi', 'TV', 'Hot Water'] : ['Ceiling Fan', 'WiFi', 'Hot Water'];

      if (typeRows.length > 0) {
        const cfg = typeRows[0];
        basePrice = acFlag ? parseFloat(cfg.preset_ac_price) : parseFloat(cfg.preset_non_ac_price);
        maxOcc = parseInt(cfg.default_occupancy || 2, 10);
        try {
          const parsedAm = JSON.parse(cfg.default_amenities || '[]');
          if (Array.isArray(parsedAm) && parsedAm.length > 0) {
            amenitiesArr = acFlag ? parsedAm : parsedAm.filter(a => a !== 'AC');
          }
        } catch {}
      }

      const cgst = 2.50;
      const sgst = 2.50;
      const totalPrice = Math.round((basePrice + basePrice * 0.05) * 100) / 100;
      const amenitiesJson = JSON.stringify(amenitiesArr);

      const rowsToInsert = [];
      for (let i = 1; i <= roomCount; i++) {
        const roomNumber = String(floorNum * 100 + i);
        rowsToInsert.push([
          roomNumber, selectedType, acFlag, floorNum,
          basePrice, cgst, sgst, totalPrice, maxOcc, amenitiesJson
        ]);
      }

      const [roomRes] = await conn.query(
        `INSERT IGNORE INTO rooms (
          room_number, room_type, is_ac, floor, price_per_night,
          cgst_rate, sgst_rate, total_price, max_occupancy, amenities
        ) VALUES ?`,
        [rowsToInsert]
      );
      createdRooms = roomRes.affectedRows || 0;
    }

    await conn.commit();
    conn.release();

    const [createdFloor] = await pool.query('SELECT * FROM floors WHERE id = ?', [floorId]);
    res.status(201).json({
      message: wasRestored
        ? `Floor ${floorNum} restored & updated${createdRooms > 0 ? ` with ${createdRooms} starter room(s)` : ''}.`
        : `Floor ${floorNum} (${label}) added${createdRooms > 0 ? ` with ${createdRooms} starter room(s)` : ''}.`,
      floor: {
        ...createdFloor[0],
        floor_number: Number(createdFloor[0].floor_number),
        is_active: createdFloor[0].is_active === 1
      },
      createdRooms
    });
  } catch (err) {
    try { await conn.rollback(); } catch {}
    try { conn.release(); } catch {}
    res.status(500).json({ error: err.message });
  }
});

// PUT /floors/:id - Update floor metadata
router.put('/floors/:id', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT * FROM floors WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Floor not found' });

    const { floor_name, description, is_active } = req.body || {};
    const newName = floor_name && String(floor_name).trim() ? String(floor_name).trim() : existing[0].floor_name;
    const newDesc = description !== undefined ? (description ? String(description).trim() : null) : existing[0].description;
    const newActive = is_active !== undefined ? (is_active ? 1 : 0) : existing[0].is_active;

    await pool.query(
      'UPDATE floors SET floor_name = ?, description = ?, is_active = ? WHERE id = ?',
      [newName, newDesc, newActive, req.params.id]
    );

    const [updated] = await pool.query('SELECT * FROM floors WHERE id = ?', [req.params.id]);
    res.json({
      ...updated[0],
      floor_number: Number(updated[0].floor_number),
      is_active: updated[0].is_active === 1
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /floors/:id/toggle-active - Enable or suspend floor visibility
router.patch('/floors/:id/toggle-active', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT * FROM floors WHERE id = ? AND (is_deleted = 0 OR is_deleted IS NULL)', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Floor not found' });

    const newActive = existing[0].is_active ? 0 : 1;
    await pool.query('UPDATE floors SET is_active = ? WHERE id = ?', [newActive, req.params.id]);

    res.json({
      message: `Floor ${existing[0].floor_number} (${existing[0].floor_name}) is now ${newActive ? 'Active' : 'Inactive'}.`,
      is_active: newActive === 1
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /floors/:id - Zero-Loss Soft Delete floor & its rooms (blocked if live bookings/occupied rooms exist)
router.delete('/floors/:id', requireAdmin, async (req, res) => {
  const pool = await getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existing] = await conn.query(
      'SELECT * FROM floors WHERE id = ? AND (is_deleted = 0 OR is_deleted IS NULL) FOR UPDATE',
      [req.params.id]
    );
    if (existing.length === 0) {
      await conn.rollback();
      conn.release();
      return res.status(404).json({ error: 'Floor not found or already deleted.' });
    }

    const floorRow = existing[0];
    const [busyRows] = await conn.query(
      `SELECT COUNT(DISTINCT r.id) as cnt
       FROM rooms r
       LEFT JOIN bookings b ON b.room_id = r.id
         AND (b.is_deleted = 0 OR b.is_deleted IS NULL)
         AND b.status IN ('confirmed', 'checked_in')
       WHERE r.floor = ? AND (r.is_deleted = 0 OR r.is_deleted IS NULL)
         AND (r.status = 'occupied' OR b.id IS NOT NULL)`,
      [floorRow.floor_number]
    );

    if ((busyRows[0]?.cnt || 0) > 0) {
      await conn.rollback();
      conn.release();
      return res.status(409).json({
        error: `Cannot delete Floor ${floorRow.floor_number}: ${busyRows[0].cnt} room(s) have active/upcoming bookings or are currently occupied. Cancel or check out bookings first.`
      });
    }

    await conn.query('UPDATE floors SET is_deleted = 1, deleted_at = NOW() WHERE id = ?', [floorRow.id]);
    const [archivedRoomsRes] = await conn.query(
      'UPDATE rooms SET is_deleted = 1, deleted_at = NOW(), archived_by_floor = 1 WHERE floor = ? AND (is_deleted = 0 OR is_deleted IS NULL)',
      [floorRow.floor_number]
    );

    await conn.commit();
    conn.release();

    const archivedCount = archivedRoomsRes.affectedRows || 0;
    res.json({
      message: `Floor ${floorRow.floor_number} (${floorRow.floor_name}) and ${archivedCount} room(s) moved to Recycle Bin (can be restored anytime).`,
      floor_number: floorRow.floor_number,
      archivedRoomsCount: archivedCount
    });
  } catch (err) {
    try { await conn.rollback(); } catch {}
    try { conn.release(); } catch {}
    res.status(500).json({ error: err.message });
  }
});

// ======================== END FLOOR ROUTES ========================

// POST /seed-mock-500 - Ensure 500 mock rooms exist (101..1050 across Floors 1-10)
router.post('/seed-mock-500', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await seed500MockRooms(pool, { force: true });
    res.json({
      message: `Mock rooms ready (${result.total} total active rooms, ${result.inserted} newly added).`,
      ...result
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /:id - get room by id
router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    const [rooms] = await pool.query('SELECT * FROM rooms WHERE id = ?', [req.params.id]);
    if (rooms.length === 0) return res.status(404).json({ error: 'Room not found' });

    const room = rooms[0];
    room.amenities = safeParseAmenities(room.amenities);
    room.is_ac = room.is_ac === 1;
    res.json(room);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST / - create new room (Admin Only)
router.post('/', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const {
      room_number, room_type, is_ac, floor, price_per_night,
      max_occupancy, amenities
    } = req.body;

    if (!room_number || !room_type || floor === undefined || !price_per_night) {
      return res.status(400).json({ error: 'room_number, room_type, floor, and price_per_night are required' });
    }

    const [existing] = await pool.query('SELECT id FROM rooms WHERE room_number = ?', [room_number]);
    if (existing.length > 0) {
      return res.status(409).json({ error: `Room ${room_number} already exists` });
    }

    const basePrice = parseFloat(price_per_night);
    const cgst = 2.50;
    const sgst = 2.50;
    const totalPrice = basePrice + (basePrice * (cgst / 100)) + (basePrice * (sgst / 100));

    const amenitiesJson = typeof amenities === 'string' ? amenities : JSON.stringify(amenities || []);

    await ensureFloorExists(pool, floor);

    const [result] = await pool.query(`
      INSERT INTO rooms (
        room_number, room_type, is_ac, floor, price_per_night,
        cgst_rate, sgst_rate, total_price, max_occupancy, amenities
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      room_number, room_type, is_ac ? 1 : 0, parseInt(floor), basePrice,
      cgst, sgst, totalPrice, parseInt(max_occupancy || 2), amenitiesJson
    ]);

    const [created] = await pool.query('SELECT * FROM rooms WHERE id = ?', [result.insertId]);
    created[0].amenities = safeParseAmenities(created[0].amenities);
    res.status(201).json(created[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /:id - update room (Admin Only)
router.put('/:id', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT * FROM rooms WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Room not found' });

    const {
      room_number, room_type, is_ac, floor, price_per_night,
      max_occupancy, amenities, status
    } = req.body;

    const basePrice = price_per_night ? parseFloat(price_per_night) : existing[0].price_per_night;
    const cgst = 2.50;
    const sgst = 2.50;
    const totalPrice = basePrice + (basePrice * (cgst / 100)) + (basePrice * (sgst / 100));
    const amenitiesJson = amenities !== undefined ? (typeof amenities === 'string' ? amenities : JSON.stringify(amenities)) : existing[0].amenities;

    const targetFloor = floor !== undefined ? parseInt(floor) : existing[0].floor;
    await ensureFloorExists(pool, targetFloor);

    await pool.query(`
      UPDATE rooms SET
        room_number = ?,
        room_type = ?,
        is_ac = ?,
        floor = ?,
        price_per_night = ?,
        total_price = ?,
        max_occupancy = ?,
        amenities = ?,
        status = ?
      WHERE id = ?
    `, [
      room_number || existing[0].room_number,
      room_type || existing[0].room_type,
      is_ac !== undefined ? (is_ac ? 1 : 0) : existing[0].is_ac,
      targetFloor,
      basePrice,
      totalPrice,
      max_occupancy !== undefined ? parseInt(max_occupancy) : existing[0].max_occupancy,
      amenitiesJson,
      status || existing[0].status,
      req.params.id
    ]);

    const [updated] = await pool.query('SELECT * FROM rooms WHERE id = ?', [req.params.id]);
    updated[0].amenities = safeParseAmenities(updated[0].amenities);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /:id/status - Update room status (Admin Only)
router.patch('/:id/status', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const { status, maintenance_reason, maintenance_ready_by, maintenance_cost } = req.body;
    const validStatuses = ['vacant', 'occupied', 'maintenance', 'cleaning'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${validStatuses.join(', ')}` });
    }

    const [existing] = await pool.query('SELECT * FROM rooms WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Room not found' });
    const currentRoom = existing[0];

    if (status === 'maintenance') {
      await pool.query(`
        UPDATE rooms SET 
          status = 'maintenance',
          maintenance_reason = ?,
          maintenance_ready_by = ?,
          maintenance_cost = ?
        WHERE id = ?
      `, [maintenance_reason || null, maintenance_ready_by || null, maintenance_cost || 0, req.params.id]);

      // If maintenance cost recorded, log it in expenses
      if (maintenance_cost && Number(maintenance_cost) > 0) {
        const today = new Date().toISOString().slice(0, 10);
        await pool.query(`
          INSERT INTO expenses (expense_date, category, title, amount, payment_method, room_id, notes)
          VALUES (?, 'Repairs', ?, ?, 'Cash', ?, ?)
        `, [
          today,
          `Repair Room ${currentRoom.room_number}: ${maintenance_reason || 'General maintenance'}`,
          Number(maintenance_cost),
          req.params.id,
          `Scheduled ready by: ${maintenance_ready_by || 'Not specified'}`
        ]);
      }
    } else {
      await pool.query(`
        UPDATE rooms SET 
          status = ?,
          maintenance_reason = NULL,
          maintenance_ready_by = NULL
        WHERE id = ?
      `, [status, req.params.id]);
    }

    const [updated] = await pool.query('SELECT * FROM rooms WHERE id = ?', [req.params.id]);
    updated[0].amenities = safeParseAmenities(updated[0].amenities);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /:id/toggle-active (Admin Only)
router.patch('/:id/toggle-active', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT * FROM rooms WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Room not found' });

    const newActive = existing[0].is_active ? 0 : 1;
    await pool.query('UPDATE rooms SET is_active = ? WHERE id = ?', [newActive, req.params.id]);

    const [updated] = await pool.query('SELECT * FROM rooms WHERE id = ?', [req.params.id]);
    updated[0].amenities = safeParseAmenities(updated[0].amenities);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /:id - Soft delete (Move to Recycle Bin) (Admin Only)
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT * FROM rooms WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Room not found' });

    await pool.query('UPDATE rooms SET is_deleted = 1, deleted_at = NOW(), archived_by_floor = 0 WHERE id = ?', [req.params.id]);
    res.json({ message: `Room ${existing[0].room_number} moved to Recycle Bin (Soft Deleted)` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/restore - Restore from Recycle Bin (Admin Only)
router.post('/:id/restore', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT floor FROM rooms WHERE id = ?', [req.params.id]);
    if (existing.length > 0) {
      await ensureFloorExists(pool, existing[0].floor);
    }
    await pool.query('UPDATE rooms SET is_deleted = 0, deleted_at = NULL, archived_by_floor = 0 WHERE id = ?', [req.params.id]);
    res.json({ message: 'Room restored from Recycle Bin successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
