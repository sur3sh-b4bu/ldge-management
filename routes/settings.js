const { hashPassword } = require('../utils/password');
const express = require('express');
const router = express.Router();
const { getPool } = require('../db/mysql');
const { requireAdmin } = require('../middleware/auth');

const { requireAccountAdmin } = require('../utils/discount');
const auth = require('./auth');
router.post(['/login', '/google-login', '/admin-google-login', '/verify-otp'], auth);

// GET /api/settings
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const isAdminReq = req.headers['x-user-role'] === 'admin';
    const [rows] = await pool.query('SELECT key_name, value_text FROM settings');
    const result = {};
    rows.forEach(r => {
      if (r.key_name === 'google_client_secret' && !isAdminReq) return;
      result[r.key_name] = r.value_text;
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/settings (Admin Only)
router.put('/', requireAccountAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const updates = req.body;
    if ('upi_id' in updates || 'upi_name' in updates) {
      updates.upi_id = String(updates.upi_id || '').trim().toLowerCase();
      updates.upi_name = String(updates.upi_name || '').trim();
      if ((updates.upi_id || updates.upi_name) && (updates.upi_id === 'sample@demo' || !require('./payments').validUpi(updates.upi_id) || !updates.upi_name || updates.upi_name.length > 100)) {
        return res.status(400).json({error:'Enter a valid lodge UPI ID and payee name, or clear both.'});
      }
    }
    for (const [key, val] of Object.entries(updates)) {
      await pool.query(
        'INSERT INTO settings (key_name, value_text) VALUES (?, ?) ON DUPLICATE KEY UPDATE value_text = ?',
        [key, String(val), String(val)]
      );
    }
    res.json({ message: 'Settings updated successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/users - List all user and admin accounts
router.get('/users', async (req, res) => {
  try {
    const pool = await getPool();
    const [users] = await pool.query(
      'SELECT id, username, email, full_name, role, phone, is_active, created_at FROM users WHERE (is_deleted = 0 OR is_deleted IS NULL) ORDER BY id DESC'
    );
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/settings/users - Create account (Admin Only)
router.post('/users', requireAccountAdmin, async (req, res) => {
  try {
    const { username, password, full_name, role, phone, email } = req.body;
    if (!username || !password || !full_name || typeof email !== 'string' || !email.trim().includes('@')) {
      return res.status(400).json({ error: 'Username, password, full name and email are required' });
    }

    const pool = await getPool();
    const [existing] = await pool.query('SELECT id FROM users WHERE username = ? OR email = ?', [username, email.trim()]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Username or email already taken' });
    }

    const [result] = await pool.query(
      'INSERT INTO users (username, email, password, full_name, role, phone) VALUES (?, ?, ?, ?, ?, ?)',
      [username, email.trim().toLowerCase(), await hashPassword(password), full_name, role || 'admin', phone || null]
    );

    res.status(201).json({
      id: result.insertId,
      username,
      email: email || null,
      full_name,
      role: role || 'admin',
      phone: phone || null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/settings/users/:id/role - Admin promotes user to Admin or demotes to User (Admin Only)
router.patch('/users/:id/role', requireAccountAdmin, async (req, res) => {
  try {
    const { role } = req.body;
    if (!role || !['admin', 'user', 'staff'].includes(role)) {
      return res.status(400).json({ error: 'Valid role required: admin, user, or staff' });
    }

    const pool = await getPool();
    const [existing] = await pool.query('SELECT id, username, full_name, role FROM users WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'User not found' });

    // Protect primary master admin from demotion
    if (existing[0].username === 'admin' && role !== 'admin') {
      return res.status(400).json({ error: 'Cannot demote the primary master admin account.' });
    }

    await pool.query('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id]);

    res.json({
      message: `Updated ${existing[0].full_name} (${existing[0].username}) to ${role.toUpperCase()}`,
      userId: req.params.id,
      newRole: role
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/settings/users/:id/toggle-active - Deactivate or activate account (Admin Only)
router.patch('/users/:id/toggle-active', requireAccountAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT id, username, full_name, is_active FROM users WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'User not found' });

    if (existing[0].username === 'admin') {
      return res.status(400).json({ error: 'Cannot deactivate master admin.' });
    }

    const newActive = existing[0].is_active ? 0 : 1;
    await pool.query('UPDATE users SET is_active = ? WHERE id = ?', [newActive, req.params.id]);

    res.json({
      message: `User ${existing[0].full_name} is now ${newActive ? 'Active' : 'Deactivated'}`,
      isActive: newActive === 1
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/settings/users/:id - Delete account (Admin Only)
router.delete('/users/:id', requireAccountAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT id, username, full_name FROM users WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'User not found' });

    if (existing[0].username === 'admin') {
      return res.status(400).json({ error: 'Cannot delete master admin account.' });
    }

    await pool.query('UPDATE users SET is_deleted = 1, deleted_at = NOW() WHERE id = ?', [req.params.id]);
    res.json({ message: `Account ${existing[0].full_name} deleted successfully.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/recycle-bin - Full Zero-Data-Loss Audit Log
router.get('/recycle-bin', async (req, res) => {
  try {
    const pool = await getPool();

    const [deletedRooms] = await pool.query(
      "SELECT id, room_number as title, CONCAT(room_type, ' - Floor ', floor) as subtitle, deleted_at, 'room' as type FROM rooms WHERE is_deleted = 1 ORDER BY deleted_at DESC"
    );

    const [deletedGuests] = await pool.query(
      "SELECT id, full_name as title, CONCAT('Phone: ', phone, ' • Aadhar: ', aadhar_number) as subtitle, deleted_at, 'guest' as type FROM guests WHERE is_deleted = 1 ORDER BY deleted_at DESC"
    );

    const [deletedBookings] = await pool.query(
      "SELECT id, booking_id as title, CONCAT('Total: ₹', total_amount, ' • Status: ', status) as subtitle, deleted_at, 'booking' as type FROM bookings WHERE is_deleted = 1 ORDER BY deleted_at DESC"
    );

    const [deletedExpenses] = await pool.query(
      "SELECT id, title, CONCAT('₹', amount, ' - ', category) as subtitle, deleted_at, 'expense' as type FROM expenses WHERE is_deleted = 1 ORDER BY deleted_at DESC"
    );

    const [deletedUsers] = await pool.query(
      "SELECT id, full_name as title, CONCAT(username, ' • Role: ', role) as subtitle, deleted_at, 'user' as type FROM users WHERE is_deleted = 1 ORDER BY deleted_at DESC"
    );

    const [deletedRoomTypes] = await pool.query(
      "SELECT id, name as title, CONCAT('AC: ₹', preset_ac_price, ' / Non-AC: ₹', preset_non_ac_price) as subtitle, deleted_at, 'room_type' as type FROM room_types WHERE is_deleted = 1 ORDER BY deleted_at DESC"
    );

    const [deletedAmenities] = await pool.query(
      "SELECT id, name as title, CONCAT('Icon: ', icon) as subtitle, deleted_at, 'amenity' as type FROM amenities WHERE is_deleted = 1 ORDER BY deleted_at DESC"
    );

    const [deletedFloors] = await pool.query(
      "SELECT id, CONCAT('Floor ', floor_number, ' — ', floor_name) as title, COALESCE(description, 'Floor & archived rooms on this floor') as subtitle, deleted_at, 'floor' as type FROM floors WHERE is_deleted = 1 ORDER BY deleted_at DESC"
    );

    const totalDeleted = deletedRooms.length + deletedGuests.length + deletedBookings.length + deletedExpenses.length + deletedUsers.length + deletedRoomTypes.length + deletedAmenities.length + deletedFloors.length;

    res.json({
      totalDeleted,
      rooms: deletedRooms,
      guests: deletedGuests,
      bookings: deletedBookings,
      expenses: deletedExpenses,
      users: deletedUsers,
      room_types: deletedRoomTypes,
      amenities: deletedAmenities,
      floors: deletedFloors
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/settings/recycle-bin/restore (Admin Only)
router.post('/recycle-bin/restore', requireAdmin, async (req, res) => {
  try {
    const { type, id } = req.body;
    if (!type || !id) return res.status(400).json({ error: 'type and id are required' });

    const pool = await getPool();
    const tableMap = {
      room: 'rooms',
      guest: 'guests',
      booking: 'bookings',
      expense: 'expenses',
      user: 'users',
      room_type: 'room_types',
      amenity: 'amenities',
      floor: 'floors'
    };

    const tableName = tableMap[type];
    if (!tableName) return res.status(400).json({ error: 'Invalid entity type' });

    if (type === 'floor') {
      const [flRows] = await pool.query('SELECT floor_number FROM floors WHERE id = ?', [id]);
      await pool.query('UPDATE floors SET is_deleted = 0, deleted_at = NULL WHERE id = ?', [id]);
      let restoredRoomsCount = 0;
      if (flRows.length > 0) {
        const [roomRes] = await pool.query(
          'UPDATE rooms SET is_deleted = 0, deleted_at = NULL, archived_by_floor = 0 WHERE floor = ? AND archived_by_floor = 1',
          [flRows[0].floor_number]
        );
        restoredRoomsCount = roomRes.affectedRows || 0;
      }
      return res.json({
        message: `FLOOR record restored${restoredRoomsCount > 0 ? ` along with ${restoredRoomsCount} archived room(s)` : ''}!`
      });
    }

    if (type === 'room') {
      const [rmRows] = await pool.query('SELECT floor FROM rooms WHERE id = ?', [id]);
      if (rmRows.length > 0) {
        await pool.query(
          `INSERT INTO floors (floor_number, floor_name, is_active, is_deleted, deleted_at)
           VALUES (?, ?, 1, 0, NULL)
           ON DUPLICATE KEY UPDATE is_deleted = 0, deleted_at = NULL`,
          [rmRows[0].floor, `Floor ${rmRows[0].floor}`]
        );
      }
      await pool.query('UPDATE rooms SET is_deleted = 0, deleted_at = NULL, archived_by_floor = 0 WHERE id = ?', [id]);
      return res.json({ message: 'ROOM record restored successfully!' });
    }

    await pool.query(`UPDATE ${tableName} SET is_deleted = 0, deleted_at = NULL WHERE id = ?`, [id]);
    res.json({ message: `${type.toUpperCase()} record restored successfully!` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/backup-export - Complete Database Backup (Includes ALL Active + Soft-Deleted Rows)
router.get('/backup-export', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [rooms] = await pool.query('SELECT * FROM rooms ORDER BY id ASC');
    const [guests] = await pool.query('SELECT * FROM guests ORDER BY id ASC');
    const [bookings] = await pool.query('SELECT * FROM bookings ORDER BY id ASC');
    const [expenses] = await pool.query('SELECT * FROM expenses ORDER BY id ASC');
    const [users] = await pool.query('SELECT id, username, email, full_name, role, phone, is_active, is_deleted, deleted_at, created_at FROM users ORDER BY id ASC');
    const [roomTypes] = await pool.query('SELECT * FROM room_types ORDER BY id ASC');
    const [amenitiesRows] = await pool.query('SELECT * FROM amenities ORDER BY id ASC');
    const [floorsRows] = await pool.query('SELECT * FROM floors ORDER BY floor_number ASC');
    const [pricingRules] = await pool.query('SELECT * FROM pricing_rules ORDER BY id ASC');
    const [settingsRows] = await pool.query('SELECT * FROM settings ORDER BY id ASC');

    res.json({
      exported_at: new Date().toISOString(),
      policy: 'zero_loss_soft_delete_complete_backup',
      counts: {
        rooms: { total: rooms.length, deleted: rooms.filter(r => r.is_deleted === 1).length },
        guests: { total: guests.length, deleted: guests.filter(g => g.is_deleted === 1).length },
        bookings: { total: bookings.length, deleted: bookings.filter(b => b.is_deleted === 1).length },
        expenses: { total: expenses.length, deleted: expenses.filter(e => e.is_deleted === 1).length },
        users: { total: users.length, deleted: users.filter(u => u.is_deleted === 1).length },
        room_types: { total: roomTypes.length, deleted: roomTypes.filter(t => t.is_deleted === 1).length },
        amenities: { total: amenitiesRows.length, deleted: amenitiesRows.filter(a => a.is_deleted === 1).length },
        floors: { total: floorsRows.length, deleted: floorsRows.filter(f => f.is_deleted === 1).length },
        pricing_rules: { total: pricingRules.length, deleted: pricingRules.filter(p => p.is_deleted === 1).length }
      },
      tables: {
        rooms,
        guests,
        bookings,
        expenses,
        users,
        room_types: roomTypes,
        amenities: amenitiesRows,
        floors: floorsRows,
        pricing_rules: pricingRules,
        settings: settingsRows
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/room-types - List all room types and their preset pricing
router.get('/room-types', async (req, res) => {
  try {
    const pool = await getPool();
    const [types] = await pool.query(
      'SELECT * FROM room_types WHERE is_deleted = 0 ORDER BY id ASC'
    );
    const parsed = types.map(t => {
      let default_amenities = [];
      try {
        default_amenities = JSON.parse(t.default_amenities || '[]');
      } catch {}
      return {
        ...t,
        preset_ac_price: parseFloat(t.preset_ac_price),
        preset_non_ac_price: parseFloat(t.preset_non_ac_price),
        default_occupancy: parseInt(t.default_occupancy || 2),
        default_amenities
      };
    });
    res.json(parsed);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/settings/room-types - Master Admin adds new room type with preset pricing (Admin Only)
router.post('/room-types', requireAdmin, async (req, res) => {
  try {
    const { name, preset_ac_price, preset_non_ac_price, default_occupancy, default_amenities, description } = req.body;
    if (!name || preset_ac_price === undefined) {
      return res.status(400).json({ error: 'Room type name and preset AC price are required' });
    }

    const pool = await getPool();
    const trimmedName = name.trim();
    const [existing] = await pool.query('SELECT id, is_deleted FROM room_types WHERE name = ?', [trimmedName]);

    const acPrice = parseFloat(preset_ac_price);
    const nonAcPrice = parseFloat(preset_non_ac_price !== undefined ? preset_non_ac_price : acPrice * 0.7);
    const occupancy = parseInt(default_occupancy || 2);
    const amenitiesJson = JSON.stringify(default_amenities || ['AC', 'TV', 'Hot Water']);

    let insertId;
    if (existing.length > 0) {
      if (existing[0].is_deleted) {
        await pool.query(
          'UPDATE room_types SET is_deleted = 0, preset_ac_price = ?, preset_non_ac_price = ?, default_occupancy = ?, default_amenities = ?, description = ? WHERE id = ?',
          [acPrice, nonAcPrice, occupancy, amenitiesJson, description || null, existing[0].id]
        );
        insertId = existing[0].id;
      } else {
        return res.status(409).json({ error: `Room type "${trimmedName}" already exists` });
      }
    } else {
      const [insert] = await pool.query(
        'INSERT INTO room_types (name, preset_ac_price, preset_non_ac_price, default_occupancy, default_amenities, description) VALUES (?, ?, ?, ?, ?, ?)',
        [trimmedName, acPrice, nonAcPrice, occupancy, amenitiesJson, description || null]
      );
      insertId = insert.insertId;
    }

    // Sync corresponding pricing rules with 2.5% CGST + 2.5% SGST
    const acTotal = acPrice + (acPrice * 0.05);
    const nonAcTotal = nonAcPrice + (nonAcPrice * 0.05);
    await pool.query(`
      INSERT INTO pricing_rules (room_type, is_ac, base_price, cgst_rate, sgst_rate, total_price, extra_bed_price)
      VALUES (?, 1, ?, 2.50, 2.50, ?, 400.00)
      ON DUPLICATE KEY UPDATE base_price = VALUES(base_price), total_price = VALUES(total_price)
    `, [trimmedName, acPrice, acTotal]);

    await pool.query(`
      INSERT INTO pricing_rules (room_type, is_ac, base_price, cgst_rate, sgst_rate, total_price, extra_bed_price)
      VALUES (?, 0, ?, 2.50, 2.50, ?, 400.00)
      ON DUPLICATE KEY UPDATE base_price = VALUES(base_price), total_price = VALUES(total_price)
    `, [trimmedName, nonAcPrice, nonAcTotal]);

    res.status(201).json({
      id: insertId,
      name: trimmedName,
      preset_ac_price: acPrice,
      preset_non_ac_price: nonAcPrice,
      default_occupancy: occupancy,
      default_amenities: default_amenities || ['AC', 'TV', 'Hot Water'],
      description
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/settings/room-types/:id - Master Admin edits room type and preset pricing (Admin Only)
router.put('/room-types/:id', requireAdmin, async (req, res) => {
  try {
    const { name, preset_ac_price, preset_non_ac_price, default_occupancy, default_amenities, description } = req.body;
    const pool = await getPool();
    const [existing] = await pool.query('SELECT * FROM room_types WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Room type not found' });

    const newName = name ? name.trim() : existing[0].name;
    const acPrice = preset_ac_price !== undefined ? parseFloat(preset_ac_price) : parseFloat(existing[0].preset_ac_price);
    const nonAcPrice = preset_non_ac_price !== undefined ? parseFloat(preset_non_ac_price) : parseFloat(existing[0].preset_non_ac_price);
    const occupancy = default_occupancy !== undefined ? parseInt(default_occupancy) : existing[0].default_occupancy;
    const amenitiesJson = default_amenities !== undefined ? JSON.stringify(default_amenities) : existing[0].default_amenities;

    await pool.query(
      'UPDATE room_types SET name = ?, preset_ac_price = ?, preset_non_ac_price = ?, default_occupancy = ?, default_amenities = ?, description = ? WHERE id = ?',
      [newName, acPrice, nonAcPrice, occupancy, amenitiesJson, description !== undefined ? description : existing[0].description, req.params.id]
    );

    // Sync with pricing rules
    const acTotal = acPrice + (acPrice * 0.05);
    const nonAcTotal = nonAcPrice + (nonAcPrice * 0.05);
    await pool.query(`
      INSERT INTO pricing_rules (room_type, is_ac, base_price, cgst_rate, sgst_rate, total_price, extra_bed_price)
      VALUES (?, 1, ?, 2.50, 2.50, ?, 400.00)
      ON DUPLICATE KEY UPDATE base_price = VALUES(base_price), total_price = VALUES(total_price)
    `, [newName, acPrice, acTotal]);

    await pool.query(`
      INSERT INTO pricing_rules (room_type, is_ac, base_price, cgst_rate, sgst_rate, total_price, extra_bed_price)
      VALUES (?, 0, ?, 2.50, 2.50, ?, 400.00)
      ON DUPLICATE KEY UPDATE base_price = VALUES(base_price), total_price = VALUES(total_price)
    `, [newName, nonAcPrice, nonAcTotal]);

    res.json({ message: 'Room type updated successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/settings/room-types/:id - Master Admin deletes room type (Admin Only)
router.delete('/room-types/:id', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.query('UPDATE room_types SET is_deleted = 1, deleted_at = NOW() WHERE id = ?', [req.params.id]);
    res.json({ message: 'Room type deleted safely' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/amenities - List customizable amenities
router.get('/amenities', async (req, res) => {
  try {
    const pool = await getPool();
    const [rows] = await pool.query('SELECT * FROM amenities WHERE (is_deleted = 0 OR is_deleted IS NULL) ORDER BY id ASC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/settings/amenities - Add custom amenity (Admin Only; restores if soft-deleted)
router.post('/amenities', requireAdmin, async (req, res) => {
  try {
    const { name, icon } = req.body || {};
    const trimmed = name ? String(name).trim() : '';
    if (!trimmed) {
      return res.status(400).json({ error: 'Amenity name is required.' });
    }
    const cleanIcon = icon ? String(icon).trim() : 'bi-check-circle';
    const pool = await getPool();

    const [existing] = await pool.query('SELECT * FROM amenities WHERE LOWER(name) = LOWER(?)', [trimmed]);
    if (existing.length > 0) {
      if (existing[0].is_deleted) {
        await pool.query('UPDATE amenities SET is_deleted = 0, deleted_at = NULL, icon = ? WHERE id = ?', [cleanIcon, existing[0].id]);
        const [restored] = await pool.query('SELECT * FROM amenities WHERE id = ?', [existing[0].id]);
        return res.status(201).json(restored[0]);
      }
      return res.status(409).json({ error: `Amenity "${existing[0].name}" already exists.` });
    }

    const [ins] = await pool.query('INSERT INTO amenities (name, icon) VALUES (?, ?)', [trimmed, cleanIcon]);
    const [created] = await pool.query('SELECT * FROM amenities WHERE id = ?', [ins.insertId]);
    res.status(201).json(created[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/settings/amenities/:id - Soft delete amenity (Admin Only)
router.delete('/amenities/:id', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.query('UPDATE amenities SET is_deleted = 1, deleted_at = NOW() WHERE id = ?', [req.params.id]);
    res.json({ message: 'Amenity archived in Recycle Bin safely.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
