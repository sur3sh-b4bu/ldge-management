const { randomUUID } = require('node:crypto');
const { validateDiscount, insertBooking, readDiscount } = require('../utils/discount');
const express = require('express');
const router = express.Router();
const { getPool } = require('../db/mysql');
const { calculateCancellationPolicy } = require('../utils/cancellation');

async function isAccountDeactivated(db, email) {
  if (!email) return false;
  const [rows] = await db.query(
    'SELECT is_active FROM users WHERE LOWER(email) = ? AND (is_deleted = 0 OR is_deleted IS NULL) LIMIT 1',
    [String(email).toLowerCase().trim()]
  );
  return rows.length > 0 && !rows[0].is_active;
}

function generateBookingId() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `BK-${dateStr}-${rand}`;
}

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

// Authentic Tuticorin (Tuty / Thoothukudi) Coastal Lodge Photos & Room Data
const LODGE_PHOTOS = {
  '101': 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80', // Coastal Breeze AC Lodge
  '102': 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=800&q=80', // Harbor View Economy Cabin
  '103': 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80', // Pearl City Royal Chalet Suite
  '104': 'https://images.unsplash.com/photo-1591088398332-8a7791972843?auto=format&fit=crop&w=800&q=80', // Thoothukudi Palm Grove Suite
  '201': 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=800&q=80', // Gulf of Mannar Deluxe Chalet
  '202': 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=800&q=80', // Hare Island Causeway View Cabin
  '203': 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=800&q=80', // Roche Park Executive Chalet
  '204': 'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?auto=format&fit=crop&w=800&q=80', // Beach Road Coastal Chalet
  '301': 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=80', // Pearl City Panoramic Penthouse
  '302': 'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=800&q=80'  // Ocean View Presidential Chalet
};

const TUTY_ROOM_TITLES = {
  '101': 'Coastal Breeze AC Lodge (Single Room)',
  '102': 'Tuticorin Old Port Economy Cabin (Non-AC Single)',
  '103': 'Pearl City Royal Chalet Suite (AC Double)',
  '104': 'Thoothukudi Palm Grove Suite (Non-AC Double)',
  '201': 'Gulf of Mannar Deluxe Chalet (AC Single)',
  '202': 'Hare Island Causeway View Cabin (Non-AC Single)',
  '203': 'Roche Park Executive Chalet (AC Double)',
  '204': 'Beach Road Coastal Chalet (Non-AC Double)',
  '301': 'Pearl City Panoramic Penthouse (AC Single)',
  '302': 'Ocean View Presidential Chalet (AC Double)'
};

const TUTY_VIEW_TYPES = {
  '101': 'Roche Park & Coastal Palm Promenade View',
  '102': 'Tuticorin Old Port & Sea Breeze',
  '103': 'Pearl City Beachfront Ocean View',
  '104': 'Palmyra Palm Grove Canopy View',
  '201': 'Gulf of Mannar Blue Waters View',
  '202': 'Hare Island Lighthouse View',
  '203': 'Roche Park Promenade Shore View',
  '204': 'Tuticorin Beach Road Breeze View',
  '301': 'High-Floor Panoramic Ocean View',
  '302': '360° Gulf of Mannar & VOC Port View'
};

const DEFAULT_LODGE_PHOTO = 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80';

function toLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysStr(dateStr, days) {
  if (!dateStr) return toLocalDateStr(new Date());
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toLocalDateStr(dt);
}

// GET /api/public/rooms - Interactive room deck layout with availability for specific date range
// STRICT PRIVACY: Returns zero guest names or personal info
router.get('/rooms', async (req, res) => {
  try {
    const pool = await getPool();
    const today = toLocalDateStr(new Date());

    let checkInDate = req.query.check_in || today;
    let checkOutDate = req.query.check_out || addDaysStr(checkInDate, 1);

    // Safeguard: Ensure check_out is strictly after check_in
    if (checkOutDate <= checkInDate) {
      checkOutDate = addDaysStr(checkInDate, 1);
    }

    const d1 = new Date(`${checkInDate}T00:00:00`).getTime();
    const d2 = new Date(`${checkOutDate}T00:00:00`).getTime();
    const requestedNights = Math.max(1, Math.round((d2 - d1) / 86400000));

    // Fetch all active, non-deleted rooms on active, non-deleted floors
    let query = `
      SELECT r.*
      FROM rooms r
      LEFT JOIN floors f ON r.floor = f.floor_number
      WHERE r.is_active = 1
        AND (r.is_deleted = 0 OR r.is_deleted IS NULL)
        AND (f.id IS NULL OR (f.is_active = 1 AND (f.is_deleted = 0 OR f.is_deleted IS NULL)))
    `;
    const params = [];

    if (req.query.room_type) {
      query += ' AND r.room_type = ?';
      params.push(req.query.room_type);
    }
    if (req.query.is_ac !== undefined && req.query.is_ac !== '') {
      query += ' AND r.is_ac = ?';
      params.push(parseInt(req.query.is_ac));
    }
    query += ' ORDER BY r.floor ASC, LENGTH(r.room_number) ASC, r.room_number ASC';

    const [rooms] = await pool.query(query, params);

    // Fetch all active/upcoming bookings (strict privacy: dates & status only)
    const [activeBookings] = await pool.query(`
      SELECT room_id, status, check_in_date, check_out_date
      FROM bookings
      WHERE (is_deleted = 0 OR is_deleted IS NULL)
        AND status IN ('confirmed', 'checked_in')
        AND (check_out_date >= ? OR check_out_date > ? OR status = 'checked_in')
      ORDER BY check_in_date ASC
    `, [today, checkInDate]);

    const bookingsByRoom = {};
    for (const b of activeBookings) {
      if (!bookingsByRoom[b.room_id]) bookingsByRoom[b.room_id] = [];
      bookingsByRoom[b.room_id].push({
        check_in_date: String(b.check_in_date).slice(0, 10),
        check_out_date: String(b.check_out_date).slice(0, 10),
        status: b.status
      });
    }

    // Construct deck layout - only room specs, availability & anonymous booked date ranges
    const roomDeck = rooms.map(r => {
      const isMaintenance = r.status === 'maintenance';
      const rawBookings = bookingsByRoom[r.id] || [];

      // Normalize ranges (if a checked_in booking has overdue checkout while room stays physically occupied, treat block through tomorrow)
      const effectiveBookings = rawBookings.map(b => {
        if (b.status === 'checked_in' && r.status === 'occupied' && b.check_out_date <= today) {
          return {
            check_in_date: b.check_in_date,
            check_out_date: addDaysStr(today, 1),
            status: b.status
          };
        }
        return b;
      });

      const conflictingBookings = effectiveBookings.filter(
        b => b.check_in_date < checkOutDate && b.check_out_date > checkInDate
      );

      const isPhysicallyOccupiedToday = (checkInDate <= today && checkOutDate > today && r.status === 'occupied');
      if (isPhysicallyOccupiedToday && conflictingBookings.length === 0) {
        conflictingBookings.push({
          check_in_date: today,
          check_out_date: addDaysStr(today, 1),
          status: 'occupied'
        });
      }

      const bookedRanges = effectiveBookings.filter(
        b => b.check_out_date > today || (b.check_in_date < checkOutDate && b.check_out_date > checkInDate)
      );
      if (isPhysicallyOccupiedToday && bookedRanges.length === 0) {
        bookedRanges.push({
          check_in_date: today,
          check_out_date: addDaysStr(today, 1),
          status: 'occupied'
        });
      }

      const isBooked = conflictingBookings.length > 0 || isPhysicallyOccupiedToday;

      let availabilityState = 'available';
      if (isMaintenance) availabilityState = 'maintenance';
      else if (isBooked) availabilityState = 'booked';

      const conflictRange = conflictingBookings.length > 0 ? conflictingBookings[0] : null;

      // Compute earliest conflict-free start & checkout dates for the guest's requested stay duration
      let nextAvailableDate = null;
      let nextAvailableCheckout = null;
      if (isBooked && conflictingBookings.length > 0) {
        let candidate = conflictingBookings[conflictingBookings.length - 1].check_out_date;
        if (candidate < today) candidate = addDaysStr(today, 1);

        let guard = 0;
        while (guard < 60) {
          guard++;
          const candidateEnd = addDaysStr(candidate, requestedNights);
          const overlap = effectiveBookings.find(
            b => b.check_in_date < candidateEnd && b.check_out_date > candidate
          );
          if (!overlap) break;
          candidate = overlap.check_out_date > candidate ? overlap.check_out_date : addDaysStr(candidate, 1);
        }
        nextAvailableDate = candidate;
        nextAvailableCheckout = addDaysStr(candidate, requestedNights);
      }

      return {
        id: r.id,
        room_number: r.room_number,
        room_type: r.room_type,
        lodge_title: `${r.is_ac === 1 ? 'AC' : 'Non-AC'} ${r.room_type}`,
        image_url: LODGE_PHOTOS[r.room_number] || DEFAULT_LODGE_PHOTO,
        view_type: `Floor ${r.floor} • ${r.is_ac === 1 ? 'Air Conditioned' : 'Non-AC'}`,
        is_ac: r.is_ac === 1,
        floor: r.floor,
        base_price: parseFloat(r.price_per_night),
        cgst_rate: parseFloat(r.cgst_rate || 2.5),
        sgst_rate: parseFloat(r.sgst_rate || 2.5),
        total_price: parseFloat(r.total_price),
        max_occupancy: r.max_occupancy,
        amenities: safeParseAmenities(r.amenities),
        maintenance_reason: r.maintenance_reason,
        availability: availabilityState,
        is_selectable: availabilityState === 'available',
        booked_ranges: bookedRanges,
        conflict_range: conflictRange,
        next_available_date: nextAvailableDate,
        next_available_checkout: nextAvailableCheckout
      };
    });

    // Group by floor for the interactive deck UI
    const floorsMap = {};
    roomDeck.forEach(r => {
      const fl = `Floor ${r.floor}`;
      if (!floorsMap[fl]) floorsMap[fl] = [];
      floorsMap[fl].push(r);
    });

    res.json({
      check_in_date: checkInDate,
      check_out_date: checkOutDate,
      total_rooms: roomDeck.length,
      available_count: roomDeck.filter(r => r.is_selectable).length,
      rooms: roomDeck,
      floors: Object.keys(floorsMap).map(fl => ({
        floor_label: fl,
        rooms: floorsMap[fl]
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/public/book - Direct instant online room booking with guest Gmail association
router.post('/book', validateDiscount, async (req, res) => {
  try {
    const pool = await getPool();
    const today = toLocalDateStr(new Date());
    const {
      room_id, check_in_date, check_out_date, num_guests,
      has_extra_bed, full_name, phone, email, aadhar_number, address
    } = req.body;

    if (!room_id || !check_in_date || !check_out_date || !full_name || !phone) {
      return res.status(400).json({ error: 'Missing mandatory reservation details (Room, Dates, Name, Phone).' });
    }

    if (check_out_date <= check_in_date) {
      return res.status(400).json({ error: 'Check-out date must be strictly after Check-in date.' });
    }

    const cleanEmail = email ? email.toLowerCase().trim() : null;

    if (await isAccountDeactivated(pool, cleanEmail)) {
      return res.status(403).json({ error: 'Your account has been deactivated by Lodge Admin and cannot make reservations.' });
    }

    // 1. Verify Room existence (and ensure parent floor is active & not deleted)
    const [rooms] = await pool.query(`
      SELECT r.*
      FROM rooms r
      LEFT JOIN floors f ON r.floor = f.floor_number
      WHERE r.id = ?
        AND r.is_active = 1
        AND (r.is_deleted = 0 OR r.is_deleted IS NULL)
        AND (f.id IS NULL OR (f.is_active = 1 AND (f.is_deleted = 0 OR f.is_deleted IS NULL)))
    `, [room_id]);
    if (rooms.length === 0) {
      return res.status(404).json({ error: 'Selected room is not available.' });
    }
    const room = rooms[0];

    if (room.status === 'maintenance') {
      return res.status(409).json({ error: `Room ${room.room_number} is currently under maintenance.` });
    }

    // Strict occupancy / capacity enforcement
    const requestedGuests = parseInt(num_guests || 1, 10);
    const maxBase = parseInt(room.max_occupancy || 2, 10);
    const maxWithBed = maxBase + 1;
    const allowedMax = has_extra_bed ? maxWithBed : maxBase;

    if (isNaN(requestedGuests) || requestedGuests < 1) {
      return res.status(400).json({ error: 'Number of persons must be at least 1.' });
    }
    if (requestedGuests > allowedMax) {
      return res.status(400).json({
        error: has_extra_bed
          ? `Room ${room.room_number} allows a maximum of ${maxWithBed} person(s) even with an Extra Bed. Please reduce persons or select multiple rooms.`
          : `Room ${room.room_number} allows a maximum of ${maxBase} person(s) (${maxWithBed} with Extra Bed). Enable Extra Bed or select multiple rooms for ${requestedGuests} person(s).`
      });
    }

    // 2. Double-check room conflict
    const [conflicts] = await pool.query(`
      SELECT id, check_in_date, check_out_date FROM bookings
      WHERE room_id = ?
        AND (is_deleted = 0 OR is_deleted IS NULL)
        AND status IN ('confirmed', 'checked_in')
        AND check_in_date < ? AND check_out_date > ?
      ORDER BY check_in_date ASC
    `, [room_id, check_out_date, check_in_date]);

    if (conflicts.length > 0) {
      const c = conflicts[0];
      return res.status(409).json({
        error: `Room ${room.room_number} is already booked from ${c.check_in_date} to ${c.check_out_date}. Please choose another date outside this booking.`,
        conflict: {
          check_in_date: String(c.check_in_date).slice(0, 10),
          check_out_date: String(c.check_out_date).slice(0, 10)
        }
      });
    }

    if (check_in_date <= today && check_out_date > today && room.status === 'occupied') {
      return res.status(409).json({
        error: `Room ${room.room_number} is currently occupied today (${today}). Please choose a future check-in date.`
      });
    }

    // 3. Insert or retrieve Guest
    let guestId = null;
    const cleanAadhar = aadhar_number ? aadhar_number.replace(/\s+/g, '') : `${phone}00`;
    
    let existingGuests = [];
    if (cleanEmail) {
      [existingGuests] = await pool.query('SELECT id FROM guests WHERE LOWER(email) = ?', [cleanEmail]);
    }
    if (existingGuests.length === 0) {
      [existingGuests] = await pool.query('SELECT id FROM guests WHERE phone = ? OR aadhar_number = ?', [phone, cleanAadhar]);
    }
    
    if (existingGuests.length > 0) {
      guestId = existingGuests[0].id;
      await pool.query(
        'UPDATE guests SET full_name = ?, email = COALESCE(?, email), phone = ?, address = COALESCE(?, address) WHERE id = ?',
        [full_name, cleanEmail, phone, address || null, guestId]
      );
    } else {
      const [insertGuest] = await pool.query(`
        INSERT INTO guests (full_name, phone, email, aadhar_number, address, nationality)
        VALUES (?, ?, ?, ?, ?, 'Indian')
      `, [full_name, phone, cleanEmail, cleanAadhar, address || null]);
      guestId = insertGuest.insertId;
    }

    // 4. Calculate exact charges & taxes (5% total GST = 2.5% CGST + 2.5% SGST)
    const d1 = new Date(check_in_date).getTime();
    const d2 = new Date(check_out_date).getTime();
    const nights = Math.max(1, Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24)));

    const basePrice = parseFloat(room.price_per_night);
    const extraBedPricePerNight = 400.00;
    const baseAmount = basePrice * nights;
    const extraBedCharge = has_extra_bed ? (extraBedPricePerNight * nights) : 0;
    const subtotal = baseAmount + extraBedCharge;

    const cgstRate = parseFloat(room.cgst_rate || 2.5);
    const sgstRate = parseFloat(room.sgst_rate || 2.5);
    const cgstAmount = Math.round((subtotal * (cgstRate / 100)) * 100) / 100;
    const sgstAmount = Math.round((subtotal * (sgstRate / 100)) * 100) / 100;
    const totalAmount = Math.round((subtotal + cgstAmount + sgstAmount) * 100) / 100;

    const paymentGroup = randomUUID();
    const bookingId = generateBookingId();

    // 5. Insert Booking (unseen notification for Admin; cancellable only until Admin confirms/locks)
    const [result] = await insertBooking(pool, req.discount, `
      INSERT INTO bookings (
        booking_id, guest_id, room_id, check_in_date, check_out_date,
        num_guests, has_extra_bed, extra_bed_charge, base_amount,
        cgst_amount, sgst_amount, total_amount, advance_paid,
        status, source, purpose_of_visit, admin_confirmed, admin_seen, payment_group
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'online', 'Online Portal Reservation', 0, 0, ?)
    `, [
      bookingId, guestId, room_id, check_in_date, check_out_date,
      parseInt(num_guests || 1), has_extra_bed ? 1 : 0, extraBedCharge, baseAmount,
      cgstAmount, sgstAmount, totalAmount, 0, paymentGroup
    ]);

    // 6. Return confirmed ticket object
    res.status(201).json({
      message: 'Room booked successfully!',
      booking_id: bookingId,
      booking_details: {
        id: result.insertId,
        payment_group: paymentGroup,
        booking_id: bookingId,
        guest_name: full_name,
        phone,
        email: cleanEmail,
        room_number: room.room_number,
        room_type: room.room_type,
        is_ac: room.is_ac === 1,
        floor: room.floor,
        check_in_date,
        check_out_date,
        nights,
        num_guests: parseInt(num_guests || 1),
        has_extra_bed: !!has_extra_bed,
        base_amount: baseAmount,
        extra_bed_charge: extraBedCharge,
        subtotal,
        cgst_amount: cgstAmount,
        sgst_amount: sgstAmount,
        total_amount: totalAmount,
        status: 'confirmed',
        created_at: new Date().toISOString()
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/public/book-multi - Atomic multi-room reservation when party exceeds single-room occupancy
router.post('/book-multi', validateDiscount, async (req, res) => {
  const pool = await getPool();
  const conn = await pool.getConnection();
  try {
    const today = toLocalDateStr(new Date());
    const {
      rooms: requestedRooms, check_in_date, check_out_date,
      full_name, phone, email, aadhar_number, address
    } = req.body;

    if (!Array.isArray(requestedRooms) || requestedRooms.length === 0 || !check_in_date || !check_out_date || !full_name || !phone) {
      conn.release();
      return res.status(400).json({ error: 'Missing mandatory multi-room reservation details.' });
    }

    if (check_out_date <= check_in_date) {
      conn.release();
      return res.status(400).json({ error: 'Check-out date must be strictly after Check-in date.' });
    }

    await conn.beginTransaction();

    // 1. Insert or retrieve Guest once
    const cleanEmail = email ? email.toLowerCase().trim() : null;
    if (await isAccountDeactivated(conn, cleanEmail)) {
      await conn.rollback();
      conn.release();
      return res.status(403).json({ error: 'Your account has been deactivated by Lodge Admin and cannot make reservations.' });
    }
    const cleanAadhar = aadhar_number ? aadhar_number.replace(/\s+/g, '') : `${phone}00`;
    let guestId = null;

    let existingGuests = [];
    if (cleanEmail) {
      [existingGuests] = await conn.query('SELECT id FROM guests WHERE LOWER(email) = ?', [cleanEmail]);
    }
    if (existingGuests.length === 0) {
      [existingGuests] = await conn.query('SELECT id FROM guests WHERE phone = ? OR aadhar_number = ?', [phone, cleanAadhar]);
    }

    if (existingGuests.length > 0) {
      guestId = existingGuests[0].id;
      await conn.query(
        'UPDATE guests SET full_name = ?, email = COALESCE(?, email), phone = ?, address = COALESCE(?, address) WHERE id = ?',
        [full_name, cleanEmail, phone, address || null, guestId]
      );
    } else {
      const [insertGuest] = await conn.query(`
        INSERT INTO guests (full_name, phone, email, aadhar_number, address, nationality)
        VALUES (?, ?, ?, ?, ?, 'Indian')
      `, [full_name, phone, cleanEmail, cleanAadhar, address || null]);
      guestId = insertGuest.insertId;
    }

    const d1 = new Date(`${check_in_date}T00:00:00`).getTime();
    const d2 = new Date(`${check_out_date}T00:00:00`).getTime();
    const nights = Math.max(1, Math.round((d2 - d1) / 86400000));

    const paymentGroup = randomUUID();
    const createdBookings = [];
    let combinedTotal = 0;
    let totalGuestsCount = 0;
    const seenIds = new Set();

    for (let i = 0; i < requestedRooms.length; i++) {
      const item = requestedRooms[i];
      const roomId = parseInt(item.room_id, 10);
      if (seenIds.has(roomId)) {
        await conn.rollback();
        conn.release();
        return res.status(400).json({ error: 'Duplicate room selected in reservation.' });
      }
      seenIds.add(roomId);

      const [roomRows] = await conn.query(`
        SELECT r.*
        FROM rooms r
        LEFT JOIN floors f ON r.floor = f.floor_number
        WHERE r.id = ?
          AND r.is_active = 1
          AND (r.is_deleted = 0 OR r.is_deleted IS NULL)
          AND (f.id IS NULL OR (f.is_active = 1 AND (f.is_deleted = 0 OR f.is_deleted IS NULL)))
        FOR UPDATE
      `, [roomId]);
      if (roomRows.length === 0) {
        await conn.rollback();
        conn.release();
        return res.status(404).json({ error: 'One of the selected rooms is unavailable.' });
      }
      const room = roomRows[0];

      if (room.status === 'maintenance') {
        await conn.rollback();
        conn.release();
        return res.status(409).json({ error: `Room ${room.room_number} is currently under maintenance.` });
      }

      const itemGuests = parseInt(item.num_guests || 1, 10);
      const hasExtraBed = !!item.has_extra_bed;
      const maxBase = parseInt(room.max_occupancy || 2, 10);
      const allowedMax = maxBase + (hasExtraBed ? 1 : 0);

      if (itemGuests < 1 || itemGuests > allowedMax) {
        await conn.rollback();
        conn.release();
        return res.status(400).json({
          error: `Room ${room.room_number} allows maximum ${allowedMax} person(s)${hasExtraBed ? ' with Extra Bed' : ''}. Cannot assign ${itemGuests} person(s).`
        });
      }

      const [conflicts] = await conn.query(`
        SELECT id, check_in_date, check_out_date FROM bookings
        WHERE room_id = ?
          AND (is_deleted = 0 OR is_deleted IS NULL)
          AND status IN ('confirmed', 'checked_in')
          AND check_in_date < ? AND check_out_date > ?
      `, [roomId, check_out_date, check_in_date]);

      if (conflicts.length > 0) {
        const c = conflicts[0];
        await conn.rollback();
        conn.release();
        return res.status(409).json({
          error: `Room ${room.room_number} is already booked from ${c.check_in_date} to ${c.check_out_date}.`
        });
      }

      if (check_in_date <= today && check_out_date > today && room.status === 'occupied') {
        await conn.rollback();
        conn.release();
        return res.status(409).json({
          error: `Room ${room.room_number} is currently occupied today (${today}). Choose a future check-in date.`
        });
      }

      const basePrice = parseFloat(room.price_per_night);
      const extraBedPricePerNight = 400.00;
      const baseAmount = basePrice * nights;
      const extraBedCharge = hasExtraBed ? (extraBedPricePerNight * nights) : 0;
      const subtotal = baseAmount + extraBedCharge;

      const cgstRate = parseFloat(room.cgst_rate || 2.5);
      const sgstRate = parseFloat(room.sgst_rate || 2.5);
      const cgstAmount = Math.round((subtotal * (cgstRate / 100)) * 100) / 100;
      const sgstAmount = Math.round((subtotal * (sgstRate / 100)) * 100) / 100;
      const totalAmount = Math.round((subtotal + cgstAmount + sgstAmount) * 100) / 100;

      const bookingId = `${generateBookingId()}-${i + 1}`;
      const [result] = await insertBooking(conn, req.discount, `
        INSERT INTO bookings (
          booking_id, guest_id, room_id, check_in_date, check_out_date,
          num_guests, has_extra_bed, extra_bed_charge, base_amount,
          cgst_amount, sgst_amount, total_amount, advance_paid,
          status, source, purpose_of_visit, admin_confirmed, admin_seen, payment_group
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'online', 'Online Multi-Room Reservation', 0, 0, ?)
      `, [
        bookingId, guestId, roomId, check_in_date, check_out_date,
        itemGuests, hasExtraBed ? 1 : 0, extraBedCharge, baseAmount,
        cgstAmount, sgstAmount, totalAmount, 0, paymentGroup
      ]);

      combinedTotal = Math.round((combinedTotal + totalAmount) * 100) / 100;
      totalGuestsCount += itemGuests;

      createdBookings.push({
        id: result.insertId,
        payment_group: paymentGroup,
        booking_id: bookingId,
        guest_name: full_name,
        phone,
        email: cleanEmail,
        room_number: room.room_number,
        room_type: room.room_type,
        is_ac: room.is_ac === 1,
        floor: room.floor,
        check_in_date,
        check_out_date,
        nights,
        num_guests: itemGuests,
        has_extra_bed: hasExtraBed,
        base_amount: baseAmount,
        extra_bed_charge: extraBedCharge,
        subtotal,
        cgst_amount: cgstAmount,
        sgst_amount: sgstAmount,
        total_amount: totalAmount,
        status: 'confirmed',
        created_at: new Date().toISOString()
      });
    }

    await conn.commit();
    conn.release();

    res.status(201).json({
      message: `${createdBookings.length} rooms booked successfully!`,
      bookings: createdBookings,
      booking_details: createdBookings[0],
      combined_total: combinedTotal,
      total_guests: totalGuestsCount
    });
  } catch (err) {
    try { await conn.rollback(); } catch {}
    try { conn.release(); } catch {}
    res.status(500).json({ error: err.message });
  }
});

// GET /api/public/my-booking/:identifier - Search guest booking by booking reference (Strict Privacy)
router.get('/my-booking/:identifier', async (req, res) => {
  try {
    const pool = await getPool();
    const query = req.params.identifier.trim();
    const { phone, email } = req.query;

    let sql = `
      SELECT b.*, EXISTS(SELECT 1 FROM upi_payments p WHERE p.payment_group=b.payment_group) AS upi_submitted, EXISTS(SELECT 1 FROM discount_requests d WHERE d.booking_id = b.id) AS has_discount_request,
             GREATEST(1, DATEDIFF(b.check_out_date, b.check_in_date)) as nights,
             (b.base_amount + COALESCE(b.extra_bed_charge, 0)) as subtotal,
             g.full_name as guest_name, g.phone as guest_phone, g.phone as phone,
             g.email as guest_email, g.email as email,
             r.room_number, r.room_type, r.is_ac, r.floor
      FROM bookings b
      JOIN guests g ON b.guest_id = g.id
      JOIN rooms r ON b.room_id = r.id
      WHERE (b.booking_id = ? OR (g.phone = ? AND ? IS NOT NULL))
        AND (b.is_deleted = 0 OR b.is_deleted IS NULL)
      ORDER BY b.created_at DESC
    `;

    const [rows] = await pool.query(sql, [query, query, phone ? query : null]);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'No reservation found matching this Reference.' });
    }

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/public/my-bookings-by-email - Privacy protected: fetch ONLY this Gmail user's reservations
router.get('/my-bookings-by-email', async (req, res) => {
  try {
    const pool = await getPool();
    const email = req.query.email ? req.query.email.toLowerCase().trim() : '';
    if (!email) {
      return res.status(400).json({ error: 'Email parameter is required' });
    }

    const [rows] = await pool.query(`
      SELECT b.*, EXISTS(SELECT 1 FROM upi_payments p WHERE p.payment_group=b.payment_group) AS upi_submitted, EXISTS(SELECT 1 FROM discount_requests d WHERE d.booking_id = b.id) AS has_discount_request,
             GREATEST(1, DATEDIFF(b.check_out_date, b.check_in_date)) as nights,
             (b.base_amount + COALESCE(b.extra_bed_charge, 0)) as subtotal,
             g.full_name as guest_name, g.phone as guest_phone, g.phone as phone,
             g.email as guest_email, g.email as email,
             r.room_number, r.room_type, r.is_ac, r.floor
      FROM bookings b
      JOIN guests g ON b.guest_id = g.id
      JOIN rooms r ON b.room_id = r.id
      WHERE LOWER(g.email) = ? AND (b.is_deleted = 0 OR b.is_deleted IS NULL)
      ORDER BY b.created_at DESC
    `, [email]);

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/public/cancellation-preview/:bookingId - Preview cancellation eligibility & partial refund
router.get('/cancellation-preview/:bookingId', async (req, res) => {
  try {
    const pool = await getPool();
    const bookingIdParam = req.params.bookingId.trim();
    const email = req.query.email ? String(req.query.email).toLowerCase().trim() : '';
    if (!email) {
      return res.status(400).json({ error: 'Email parameter is required' });
    }

    const [rows] = await pool.query(`
      SELECT b.*, g.email as guest_email
      FROM bookings b
      JOIN guests g ON b.guest_id = g.id
      WHERE b.booking_id = ? AND LOWER(g.email) = ? AND (b.is_deleted = 0 OR b.is_deleted IS NULL)
    `, [bookingIdParam, email]);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Reservation not found for this verified email.' });
    }

    res.json(calculateCancellationPolicy(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/public/cancel-booking - Guest self-cancellation (blocked if Admin-confirmed; partial refund only)
router.post('/cancel-booking', async (req, res) => {
  try {
    const pool = await getPool();
    const { booking_id, email, reason } = req.body || {};
    const cleanEmail = email ? String(email).toLowerCase().trim() : '';
    if (!booking_id || !cleanEmail) {
      return res.status(400).json({ error: 'booking_id and verified email are required.' });
    }

    const [rows] = await pool.query(`
      SELECT b.*, g.email as guest_email
      FROM bookings b
      JOIN guests g ON b.guest_id = g.id
      WHERE b.booking_id = ? AND LOWER(g.email) = ? AND (b.is_deleted = 0 OR b.is_deleted IS NULL)
    `, [String(booking_id).trim(), cleanEmail]);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Reservation not found for this guest session.' });
    }

    const booking = rows[0];
    const policy = calculateCancellationPolicy(booking);
    if (!policy.can_cancel) {
      return res.status(403).json({ error: policy.lock_reason, policy });
    }

    const cleanReason = reason ? String(reason).slice(0, 255) : 'Guest requested cancellation';
    const [cancelled] = await pool.query(`
      UPDATE bookings SET
        status = 'cancelled',
        cancelled_at = NOW(),
        cancelled_by = ?,
        cancellation_reason = ?,
        cancellation_fee = ?,
        refund_amount = ?,
        refund_percent = ?
      WHERE id = ? AND COALESCE(admin_confirmed,0)=0 AND status IN ('confirmed','checked_in')
        AND NOT EXISTS (SELECT 1 FROM upi_payments p WHERE p.payment_group=bookings.payment_group)
    `, [cleanEmail, cleanReason, policy.cancellation_fee, policy.refund_amount, policy.refund_percent, booking.id]);
    if (!cancelled.affectedRows) return res.status(409).json({error:'Payment under review or reservation locked. Contact the lodge.'});

    res.json({
      message: `Reservation ${booking.booking_id} cancelled. Fee retained: ₹${policy.cancellation_fee}. Refundable: ₹${policy.refund_amount} (${policy.refund_percent}%).`,
      policy
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
