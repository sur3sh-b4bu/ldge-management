const express = require('express');
const router = express.Router();
const { getPool } = require('../db/mysql');
const { requireAdmin } = require('../middleware/auth');

// GET / - List expenses with optional filters
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const { category, room_id, start_date, end_date } = req.query;
    let sql = `
      SELECT e.*, r.room_number, r.room_type
      FROM expenses e
      LEFT JOIN rooms r ON e.room_id = r.id
      WHERE (e.is_deleted = 0 OR e.is_deleted IS NULL)
    `;
    const params = [];

    if (category) {
      sql += ' AND e.category = ?';
      params.push(category);
    }
    if (room_id) {
      sql += ' AND e.room_id = ?';
      params.push(parseInt(room_id));
    }
    if (start_date) {
      sql += ' AND e.expense_date >= ?';
      params.push(start_date);
    }
    if (end_date) {
      sql += ' AND e.expense_date <= ?';
      params.push(end_date);
    }

    sql += ' ORDER BY e.expense_date DESC, e.id DESC';
    const [expenses] = await pool.query(sql, params);
    res.json(expenses);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /profit-loss - Comprehensive P&L calculation
router.get('/profit-loss', async (req, res) => {
  try {
    const pool = await getPool();
    const { start_date, end_date } = req.query;

    let revSql = "SELECT COALESCE(SUM(CASE WHEN status = 'cancelled' THEN COALESCE(cancellation_fee, 0) ELSE total_amount END), 0) as totalRevenue, COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as bookingCount FROM bookings WHERE (is_deleted = 0 OR is_deleted IS NULL)";
    const revParams = [];
    if (start_date) { revSql += ' AND check_in_date >= ?'; revParams.push(start_date); }
    if (end_date) { revSql += ' AND check_out_date <= ?'; revParams.push(end_date); }

    const [revResult] = await pool.query(revSql, revParams);
    const totalRevenue = parseFloat(revResult[0].totalRevenue || 0);

    let expSql = 'SELECT COALESCE(SUM(amount), 0) as totalExpenses, COUNT(*) as expenseCount FROM expenses WHERE (is_deleted = 0 OR is_deleted IS NULL)';
    const expParams = [];
    if (start_date) { expSql += ' AND expense_date >= ?'; expParams.push(start_date); }
    if (end_date) { expSql += ' AND expense_date <= ?'; expParams.push(end_date); }

    const [expResult] = await pool.query(expSql, expParams);
    const totalExpenses = parseFloat(expResult[0].totalExpenses || 0);

    let catSql = 'SELECT category, COALESCE(SUM(amount), 0) as total, COUNT(*) as count FROM expenses WHERE (is_deleted = 0 OR is_deleted IS NULL)';
    const catParams = [];
    if (start_date) { catSql += ' AND expense_date >= ?'; catParams.push(start_date); }
    if (end_date) { catSql += ' AND expense_date <= ?'; catParams.push(end_date); }
    catSql += ' GROUP BY category ORDER BY total DESC';

    const [byCategory] = await pool.query(catSql, catParams);

    const netProfit = totalRevenue - totalExpenses;
    const profitMargin = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : '0.0';

    res.json({
      totalRevenue,
      totalExpenses,
      netProfit,
      profitMargin: parseFloat(profitMargin),
      isProfitable: netProfit >= 0,
      totalBookings: revResult[0].bookingCount,
      totalExpensesCount: expResult[0].expenseCount,
      categoryBreakdown: byCategory.map(c => ({
        category: c.category,
        total: parseFloat(c.total),
        count: c.count
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST / - Create expense (Admin Only)
router.post('/', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const { expense_date, category, title, amount, payment_method, room_id, notes } = req.body;

    if (!category || !title || !amount) {
      return res.status(400).json({ error: 'category, title, and amount are required' });
    }

    const today = new Date().toISOString().slice(0, 10);
    const [result] = await pool.query(`
      INSERT INTO expenses (expense_date, category, title, amount, payment_method, room_id, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      expense_date || today,
      category,
      title,
      parseFloat(amount),
      payment_method || 'Cash',
      room_id ? parseInt(room_id) : null,
      notes || null
    ]);

    const [created] = await pool.query('SELECT * FROM expenses WHERE id = ?', [result.insertId]);
    res.status(201).json(created[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /:id - Soft delete (Admin Only)
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.query('UPDATE expenses SET is_deleted = 1, deleted_at = NOW() WHERE id = ?', [req.params.id]);
    res.json({ message: 'Expense moved to Recycle Bin' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /:id/restore (Admin Only)
router.post('/:id/restore', requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.query('UPDATE expenses SET is_deleted = 0, deleted_at = NULL WHERE id = ?', [req.params.id]);
    res.json({ message: 'Expense restored from Recycle Bin' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
