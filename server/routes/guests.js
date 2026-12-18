const express = require('express');
const router = express.Router();
const { getPool } = require('../db/mysql');
const { requireAdmin } = require('../middleware/auth');

// GET / - list guests with optional search
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const { search } = req.query;
    let sql = 'SELECT * FROM guests WHERE (is_deleted = 0 OR is_deleted IS NULL)';
    const params = [];

    if (search) {
      sql += ' AND (full_name LIKE ? OR phone LIKE ? OR aadhar_number LIKE ?)';
      const term = `%${search}%`;
      params.push(term, term, term);
    }

    sql += ' ORDER BY created_at DESC';
    const [guests] = await pool.query(sql, params);
    res.json(guests);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /:id - get guest by id
router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    const [guests] = await pool.query('SELECT * FROM guests WHERE id = ?', [req.params.id]);
    if (guests.length === 0) return res.status(404).json({ error: 'Guest not found' });
    res.json(guests[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /:id/bookings - get booking history for a guest
router.get('/:id/bookings', async (req, res) => {
  try {
    const pool = await getPool();
    const [bookings] = await pool.query(`
      SELECT b.*, r.room_number, r.room_type, r.floor, r.is_ac
      FROM bookings b
      JOIN rooms r ON b.room_id = r.id
      WHERE b.guest_id = ? AND (b.is_deleted = 0 OR b.is_deleted IS NULL)
      ORDER BY b.check_in_date DESC
    `, [req.params.id]);
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST / - create guest
router.post('/', async (req, res) => {
  try {
    const pool = await getPool();
    const { full_name, aadhar_number, phone, email, address, nationality } = req.body;

    if (!full_name || !phone) {
      return res.status(400).json({ error: 'full_name and phone are required' });
    }

    const cleanAadhar = aadhar_number ? aadhar_number.replace(/\s+/g, '') : `${phone}00`;
    const [existing] = await pool.query('SELECT id FROM guests WHERE aadhar_number = ?', [cleanAadhar]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Guest with this Aadhar number already exists' });
    }

    const [result] = await pool.query(`
      INSERT INTO guests (full_name, aadhar_number, phone, email, address, nationality)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [full_name, cleanAadhar, phone, email || null, address || null, nationality || 'Indian']);

    const [created] = await pool.query('SELECT * FROM guests WHERE id = ?', [result.insertId]);
    res.status(201).json(created[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /:id - update guest (Admin Only)
router.put('/:id', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT * FROM guests WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Guest not found' });

    const { full_name, phone, email, address, nationality } = req.body;

    await pool.query(`
      UPDATE guests SET
        full_name = ?,
        phone = ?,
        email = ?,
        address = ?,
        nationality = ?
      WHERE id = ?
    `, [
      full_name || existing[0].full_name,
      phone || existing[0].phone,
      email !== undefined ? email : existing[0].email,
      address !== undefined ? address : existing[0].address,
      nationality || existing[0].nationality,
      req.params.id
    ]);

    const [updated] = await pool.query('SELECT * FROM guests WHERE id = ?', [req.params.id]);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /:id - Soft delete (Move to Recycle Bin) (Admin Only)
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const [existing] = await pool.query('SELECT * FROM guests WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Guest not found' });

    await pool.query('UPDATE guests SET is_deleted = 1, deleted_at = NOW() WHERE id = ?', [req.params.id]);
    res.json({ message: `Guest ${existing[0].full_name} moved to Recycle Bin (Soft Deleted)` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/restore - Restore from Recycle Bin (Admin Only)
router.post('/:id/restore', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.query('UPDATE guests SET is_deleted = 0, deleted_at = NULL WHERE id = ?', [req.params.id]);
    res.json({ message: 'Guest restored from Recycle Bin successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
