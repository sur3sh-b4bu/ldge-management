const express = require('express');
const router = express.Router();
const { getPool } = require('../db/mysql');

// GET /api/pricing - Get all room tariff & pricing rules (AC, Non-AC, Single, Double, Taxes, Extra Bed)
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const [rules] = await pool.query('SELECT * FROM pricing_rules ORDER BY is_ac DESC, room_type ASC');
    const [settings] = await pool.query("SELECT key_name, value_text FROM settings WHERE key_name IN ('extra_bed_charge', 'cgst_percent', 'sgst_percent')");
    
    const settingsMap = {};
    settings.forEach(s => settingsMap[s.key_name] = s.value_text);

    res.json({
      rules,
      taxConfig: {
        cgst_rate: parseFloat(settingsMap.cgst_percent || '2.5'),
        sgst_rate: parseFloat(settingsMap.sgst_percent || '2.5'),
        extra_bed_charge: parseFloat(settingsMap.extra_bed_charge || '400')
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/pricing/:id - Update specific pricing rule (e.g. modify AC Double base price)
router.put('/:id', async (req, res) => {
  try {
    const { base_price, cgst_rate, sgst_rate, extra_bed_price } = req.body;
    const pool = await getPool();

    const base = parseFloat(base_price);
    const cgst = parseFloat(cgst_rate || 2.5);
    const sgst = parseFloat(sgst_rate || 2.5);
    const total = base + (base * (cgst / 100)) + (base * (sgst / 100));

    await pool.query(`
      UPDATE pricing_rules 
      SET base_price = ?, cgst_rate = ?, sgst_rate = ?, total_price = ?, extra_bed_price = ?
      WHERE id = ?
    `, [base, cgst, sgst, total, parseFloat(extra_bed_price || 400), req.params.id]);

    const [updated] = await pool.query('SELECT * FROM pricing_rules WHERE id = ?', [req.params.id]);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pricing/quote - Calculate exact fare quote with tax breakdown
router.post('/quote', async (req, res) => {
  try {
    const { room_type, is_ac, nights, has_extra_bed } = req.body;
    const pool = await getPool();

    const [rules] = await pool.query(
      'SELECT * FROM pricing_rules WHERE room_type = ? AND is_ac = ?',
      [room_type, is_ac ? 1 : 0]
    );

    if (rules.length === 0) {
      return res.status(404).json({ error: 'No pricing rule configured for this room type' });
    }

    const rule = rules[0];
    const n = Math.max(1, parseInt(nights || 1));
    const baseTotal = parseFloat(rule.base_price) * n;
    const extraBedTotal = has_extra_bed ? (parseFloat(rule.extra_bed_price) * n) : 0;
    const subtotal = baseTotal + extraBedTotal;

    const cgst = (subtotal * (parseFloat(rule.cgst_rate) / 100));
    const sgst = (subtotal * (parseFloat(rule.sgst_rate) / 100));
    const grandTotal = subtotal + cgst + sgst;

    res.json({
      room_type: rule.room_type,
      is_ac: rule.is_ac === 1,
      nights: n,
      base_price_per_night: parseFloat(rule.base_price),
      base_total: baseTotal,
      has_extra_bed: !!has_extra_bed,
      extra_bed_price_per_night: parseFloat(rule.extra_bed_price),
      extra_bed_total: extraBedTotal,
      subtotal,
      cgst_rate: parseFloat(rule.cgst_rate),
      cgst_amount: Math.round(cgst * 100) / 100,
      sgst_rate: parseFloat(rule.sgst_rate),
      sgst_amount: Math.round(sgst * 100) / 100,
      grand_total: Math.round(grandTotal * 100) / 100
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
