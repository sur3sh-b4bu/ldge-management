const mysql = require('mysql2/promise');
const { hashPassword, matchesPassword } = require('../utils/password');

const envPath = require('node:path').join(__dirname, '../.env');
if (require('node:fs').existsSync(envPath)) process.loadEnvFile(envPath);
const database = process.env.DB_NAME || 'lodge_db';
const ca = process.env.DB_SSL_CA?.replace(/\\n/g, '\n');
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || 'root',
  port: parseInt(process.env.DB_PORT || '3306'),
  ...(ca || process.env.DB_SSL === 'true' ? {ssl: {rejectUnauthorized:true, ...(ca ? {ca} : {})}} : {}),
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  dateStrings: true
};

let pool = null;

async function getPool() {
  if (!pool) {
    // Only bootstrap a local database. Managed services provision their own database.
    if (!process.env.DB_NAME && ['localhost','127.0.0.1','::1'].includes(dbConfig.host)) {
      const {host,user,password,port,ssl} = dbConfig;
      const rootConn = await mysql.createConnection({host,user,password,port,ssl});
      try {
        await rootConn.query('CREATE DATABASE IF NOT EXISTS lodge_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;');
      } finally {
        await rootConn.end();
      }
    }
    pool = mysql.createPool({...dbConfig, database});

    await initSchema();
    await seedInitialData();
  }
  return pool;
}

async function initSchema() {
  const p = pool;

  // 1. Settings Table
  await p.query(`
    CREATE TABLE IF NOT EXISTS settings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      key_name VARCHAR(100) NOT NULL UNIQUE,
      value_text TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 2. Pricing Rules Table (AC, Non-AC, Single, Double, CGST 2.5%, SGST 2.5%, Extra Bed 400)
  await p.query(`
    CREATE TABLE IF NOT EXISTS pricing_rules (
      id INT AUTO_INCREMENT PRIMARY KEY,
      room_type VARCHAR(50) NOT NULL,
      is_ac TINYINT(1) NOT NULL,
      base_price DECIMAL(10,2) NOT NULL,
      cgst_rate DECIMAL(5,2) DEFAULT 2.50,
      sgst_rate DECIMAL(5,2) DEFAULT 2.50,
      total_price DECIMAL(10,2) NOT NULL,
      extra_bed_price DECIMAL(10,2) DEFAULT 400.00,
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_type_ac (room_type, is_ac)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 2b. Room Types & Presets Table (Configurable by Master Admin in Settings)
  await p.query(`
    CREATE TABLE IF NOT EXISTS room_types (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(50) NOT NULL UNIQUE,
      preset_ac_price DECIMAL(10,2) NOT NULL DEFAULT 1800.00,
      preset_non_ac_price DECIMAL(10,2) NOT NULL DEFAULT 1000.00,
      default_occupancy INT NOT NULL DEFAULT 2,
      default_amenities TEXT NULL,
      description VARCHAR(255) NULL,
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 2c. Master Amenities Table (Customizable by Master Admin)
  await p.query(`
    CREATE TABLE IF NOT EXISTS amenities (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(80) NOT NULL UNIQUE,
      icon VARCHAR(60) DEFAULT 'bi-check-circle',
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 2d. Floors Master Table (Configurable Add / Deactivate / Soft-Delete by Admin)
  await p.query(`
    CREATE TABLE IF NOT EXISTS floors (
      id INT AUTO_INCREMENT PRIMARY KEY,
      floor_number INT NOT NULL UNIQUE,
      floor_name VARCHAR(100) NOT NULL,
      description VARCHAR(255) NULL,
      is_active TINYINT(1) DEFAULT 1,
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 3. Rooms Table
  await p.query(`
    CREATE TABLE IF NOT EXISTS rooms (
      id INT AUTO_INCREMENT PRIMARY KEY,
      room_number VARCHAR(20) NOT NULL UNIQUE,
      room_type VARCHAR(50) NOT NULL,
      is_ac TINYINT(1) DEFAULT 1,
      floor INT NOT NULL,
      price_per_night DECIMAL(10,2) NOT NULL,
      cgst_rate DECIMAL(5,2) DEFAULT 2.50,
      sgst_rate DECIMAL(5,2) DEFAULT 2.50,
      total_price DECIMAL(10,2) NOT NULL,
      max_occupancy INT DEFAULT 2,
      amenities TEXT,
      is_active TINYINT(1) DEFAULT 1,
      status ENUM('vacant', 'occupied', 'maintenance', 'cleaning') DEFAULT 'vacant',
      maintenance_reason VARCHAR(255) NULL,
      maintenance_ready_by DATETIME NULL,
      maintenance_cost DECIMAL(10,2) DEFAULT 0,
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 4. Guests Table
  await p.query(`
    CREATE TABLE IF NOT EXISTS guests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(100) NOT NULL,
      aadhar_number VARCHAR(20) NOT NULL UNIQUE,
      phone VARCHAR(20) NOT NULL,
      email VARCHAR(100) NULL,
      address TEXT NULL,
      nationality VARCHAR(50) DEFAULT 'Indian',
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 5. Bookings Table
  await p.query(`
    CREATE TABLE IF NOT EXISTS bookings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      booking_id VARCHAR(50) NOT NULL UNIQUE,
      guest_id INT NOT NULL,
      room_id INT NOT NULL,
      check_in_date DATE NOT NULL,
      check_out_date DATE NOT NULL,
      actual_check_in DATETIME NULL,
      actual_check_out DATETIME NULL,
      num_guests INT DEFAULT 1,
      has_extra_bed TINYINT(1) DEFAULT 0,
      extra_bed_charge DECIMAL(10,2) DEFAULT 0,
      base_amount DECIMAL(10,2) NOT NULL,
      cgst_amount DECIMAL(10,2) NOT NULL,
      sgst_amount DECIMAL(10,2) NOT NULL,
      total_amount DECIMAL(10,2) NOT NULL,
      advance_paid DECIMAL(10,2) DEFAULT 0,
      status ENUM('confirmed', 'checked_in', 'checked_out', 'cancelled') DEFAULT 'confirmed',
      source ENUM('online', 'walk_in', 'front_desk') DEFAULT 'front_desk',
      purpose_of_visit VARCHAR(100) NULL,
      id_proof_type VARCHAR(50) DEFAULT 'Aadhar',
      notes TEXT NULL,
      admin_confirmed TINYINT(1) DEFAULT 0,
      admin_confirmed_at DATETIME NULL,
      admin_confirmed_by VARCHAR(100) NULL,
      admin_seen TINYINT(1) DEFAULT 0,
      cancelled_at DATETIME NULL,
      cancelled_by VARCHAR(100) NULL,
      cancellation_reason VARCHAR(255) NULL,
      cancellation_fee DECIMAL(10,2) DEFAULT 0,
      refund_amount DECIMAL(10,2) DEFAULT 0,
      refund_percent DECIMAL(5,2) DEFAULT 0,
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_guest (guest_id),
      INDEX idx_room (room_id),
      INDEX idx_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 6. Expenses Table
  await p.query(`
    CREATE TABLE IF NOT EXISTS expenses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      expense_date DATE NOT NULL,
      category VARCHAR(50) NOT NULL,
      title VARCHAR(200) NOT NULL,
      amount DECIMAL(10,2) NOT NULL,
      payment_method VARCHAR(50) DEFAULT 'Cash',
      room_id INT NULL,
      notes TEXT NULL,
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_exp_date (expense_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 7. Users Table
  await p.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(50) NOT NULL UNIQUE,
      email VARCHAR(100) NULL,
      password VARCHAR(100) NOT NULL,
      full_name VARCHAR(100) NOT NULL,
      role VARCHAR(30) NOT NULL DEFAULT 'user',
      phone VARCHAR(20) NULL,
      avatar_url TEXT NULL,
      is_active TINYINT(1) DEFAULT 1,
      is_deleted TINYINT(1) DEFAULT 0,
      deleted_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // Migrate email, avatar_url, and role column if table already existed
  try {
    await p.query('ALTER TABLE users ADD COLUMN email VARCHAR(100) NULL AFTER username');
  } catch (e) {}
  try {
    await p.query('ALTER TABLE users ADD COLUMN avatar_url TEXT NULL AFTER phone');
  } catch (e) {}
  try {
    await p.query("ALTER TABLE users MODIFY COLUMN role VARCHAR(30) NOT NULL DEFAULT 'user'");
  } catch (e) {}

  // Ensure soft-delete flags exist on all tables + booking cancellation/admin-lock/notification columns
  try {
    await p.query('ALTER TABLE users ADD COLUMN first_login_at DATETIME NULL');
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') throw err;
  }
  await p.query(`CREATE TABLE IF NOT EXISTS discount_requests (
    booking_id INT PRIMARY KEY, reason VARCHAR(500) NOT NULL, documents MEDIUMTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  try {
    await p.query('ALTER TABLE bookings ADD COLUMN payment_group CHAR(36) NULL, ADD INDEX idx_payment_group (payment_group)');
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') throw err;
  }
  await p.query(`CREATE TABLE IF NOT EXISTS upi_payments (
    payment_group CHAR(36) PRIMARY KEY, sender_name VARCHAR(100) NOT NULL,
    sender_upi VARCHAR(100) NOT NULL, receiver_upi VARCHAR(100) NOT NULL,
    utr VARCHAR(40) NOT NULL UNIQUE, amount DECIMAL(12,2) NOT NULL,
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, verified_at DATETIME NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  try {
    await p.query('ALTER TABLE users ADD COLUMN password_failures TINYINT UNSIGNED NOT NULL DEFAULT 0');
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') throw err;
  }

  try {
    await p.query('ALTER TABLE users ADD COLUMN master_locked_until DATETIME NULL');
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') throw err;
  }
  const [[master]] = await p.query("SELECT id,password FROM users WHERE username='admin' AND role='admin'");
  if (master && !master.password.startsWith('scrypt$')) {
    const hash = await hashPassword(master.password);
    if (!await matchesPassword(master.password,hash)) throw Error('Master password migration failed');
    await p.query('UPDATE users SET password=?, password_failures=0 WHERE id=? AND BINARY password=?',
      [hash,master.id,master.password]);
  }

  const alterStatements = [
    'ALTER TABLE pricing_rules ADD COLUMN is_deleted TINYINT(1) DEFAULT 0',
    'ALTER TABLE pricing_rules ADD COLUMN deleted_at DATETIME NULL',
    'ALTER TABLE room_types ADD COLUMN deleted_at DATETIME NULL',
    'ALTER TABLE bookings ADD COLUMN admin_confirmed TINYINT(1) DEFAULT 0',
    'ALTER TABLE bookings ADD COLUMN admin_confirmed_at DATETIME NULL',
    'ALTER TABLE bookings ADD COLUMN admin_confirmed_by VARCHAR(100) NULL',
    'ALTER TABLE bookings ADD COLUMN admin_seen TINYINT(1) DEFAULT 0',
    'ALTER TABLE bookings ADD COLUMN cancelled_at DATETIME NULL',
    'ALTER TABLE bookings ADD COLUMN cancelled_by VARCHAR(100) NULL',
    'ALTER TABLE bookings ADD COLUMN cancellation_reason VARCHAR(255) NULL',
    'ALTER TABLE bookings ADD COLUMN cancellation_fee DECIMAL(10,2) DEFAULT 0',
    'ALTER TABLE bookings ADD COLUMN refund_amount DECIMAL(10,2) DEFAULT 0',
    'ALTER TABLE bookings ADD COLUMN refund_percent DECIMAL(5,2) DEFAULT 0',
    'ALTER TABLE rooms ADD COLUMN archived_by_floor TINYINT(1) DEFAULT 0'
  ];
  for (const stmt of alterStatements) {
    try { await p.query(stmt); } catch (e) {}
  }

  // Mark pre-existing bookings as seen once during migration so only newly arriving bookings notify Admin
  const [notifInit] = await p.query("SELECT value_text FROM settings WHERE key_name = 'admin_seen_migrated'");
  if (!notifInit.length) {
    await p.query('UPDATE bookings SET admin_seen = 1 WHERE admin_seen IS NULL OR admin_seen = 0');
    await p.query("UPDATE bookings SET admin_confirmed = 1 WHERE source IN ('front_desk', 'walk_in') AND status IN ('confirmed', 'checked_in')");
    await p.query("INSERT INTO settings (key_name, value_text) VALUES ('admin_seen_migrated', 'true') ON DUPLICATE KEY UPDATE value_text = 'true'");
  }
}

async function seedInitialData() {
  const p = pool;

  // 1. Seed Pricing Rules based on handwritten tariff slip:
  // AC Single: 1800 + 45 (2.5%) + 45 (2.5%) = 1890 | Extra Bed 400
  // AC Double: 2300 + 57.50 (2.5%) + 57.50 (2.5%) = 2415 | Extra Bed 400
  // Non-AC Single: 1000 + 25 (2.5%) + 25 (2.5%) = 1050 | Extra Bed 400
  // Non-AC Double: 1600 + 40 (2.5%) + 40 (2.5%) = 1680 | Extra Bed 400
  const [existingPricing] = await p.query('SELECT COUNT(*) as cnt FROM pricing_rules');
  if (existingPricing[0].cnt === 0) {
    await p.query(`
      INSERT INTO pricing_rules (room_type, is_ac, base_price, cgst_rate, sgst_rate, total_price, extra_bed_price)
      VALUES 
        ('Single Room', 1, 1800.00, 2.50, 2.50, 1890.00, 400.00),
        ('Double Room', 1, 2300.00, 2.50, 2.50, 2415.00, 400.00),
        ('Single Room', 0, 1000.00, 2.50, 2.50, 1050.00, 400.00),
        ('Double Room', 0, 1600.00, 2.50, 2.50, 1680.00, 400.00)
    `);
  }

  // 2. Seed Default Settings for Tuticorin (Tuty) without overwriting admin updates on restart
  const defaultSettings = [
    ['lodge_name', 'Pearl City Lodge • Tuticorin'],
    ['brand_short_name', 'PEARLCITY'],
    ['lodge_tagline', 'Coastal Hospitality & Comfortable Stays near Pearl City Beach'],
    ['address', '12 Beach Road, Near Pearl City Beach & Old Harbour, Tuticorin (Thoothukudi) - 628001'],
    ['phone', '+91 94431 23456'],
    ['secondary_phone', '+91 461 232 4567'],
    ['whatsapp_number', '+91 94431 23456'],
    ['email', 'reservations@tutylodges.com'],
    ['support_email', 'support@tutylodges.com'],
    ['front_desk_hours', '24/7 Front Desk & Concierge'],
    ['website_url', 'https://tutylodges.com'],
    ['facebook_url', ''],
    ['instagram_url', ''],
    ['footer_about', 'Clean coastal rooms, transparent 5% GST billing, and 24/7 front desk support near Pearl City Beach & Tuticorin Old Harbour.'],
    ['footer_notice', 'Present your Booking Reference & original Government Photo ID upon arrival.'],
    ['footer_copyright', '© 2026 Pearl City Lodge • Tuticorin. All rights reserved.'],
    ['footer_enabled', 'true'],
    ['footer_show_phone', 'true'],
    ['footer_show_whatsapp', 'true'],
    ['footer_show_email', 'true'],
    ['footer_show_map_link', 'true'],
    ['footer_show_gstin', 'true'],
    ['footer_show_social', 'true'],
    ['gstin', '33AAAAA1234A1Z5'],
    ['check_in_time', '12:00 PM'],
    ['check_out_time', '11:00 AM'],
    ['online_booking_enabled', 'true'],
    ['extra_bed_charge', '400'],
    ['cgst_percent', '2.5'],
    ['sgst_percent', '2.5'],
    ['google_client_id', '317734376926-jdm0dkic0kce7pcrqc7q4dju5diem4pt.apps.googleusercontent.com'],
    ['google_client_secret', process.env.GOOGLE_CLIENT_SECRET || ''],
    ['google_maps_latitude', '8.8053'],
    ['google_maps_longitude', '78.1557'],
    ['google_maps_location_name', 'Pearl City Beach & Roche Park, 12 Beach Road, Tuticorin (Thoothukudi), Tamil Nadu 628001'],
    ['google_maps_embed_url', 'https://maps.google.com/maps?q=8.8053,78.1557&hl=en&z=15&output=embed'],
    ['google_maps_directions_url', 'https://www.google.com/maps/dir/?api=1&destination=8.8053,78.1557'],
    ['google_maps_landmark', 'Opposite Roche Park Promenade, 200m from Pearl City Beach, Tuticorin']
  ];
  for (const [key, val] of defaultSettings) {
    await p.query('INSERT IGNORE INTO settings (key_name, value_text) VALUES (?, ?)', [key, val]);
  }

  // 2b. Seed Default Room Types (Configurable & Expandable by Master Admin)
  const [existingRoomTypes] = await p.query('SELECT COUNT(*) as cnt FROM room_types');
  if (existingRoomTypes[0].cnt === 0) {
    await p.query(`
      INSERT INTO room_types (name, preset_ac_price, preset_non_ac_price, default_occupancy, default_amenities, description)
      VALUES
        ('Single', 1800.00, 1000.00, 1, '["AC", "TV", "Hot Water"]', 'Single occupancy room with work desk and bath'),
        ('Double', 2300.00, 1600.00, 2, '["AC", "TV", "WiFi", "Hot Water"]', 'Spacious double bedroom for couples and travelers'),
        ('Suite', 3500.00, 2800.00, 3, '["AC", "TV", "WiFi", "Mini Bar", "Balcony", "Hot Water"]', 'Luxury coastal chalet suite with private ocean-view balcony'),
        ('Deluxe', 2800.00, 2200.00, 2, '["AC", "TV", "WiFi", "Balcony", "Hot Water"]', 'Premium sea breeze deluxe room')
    `);
  }

  // 2c. Seed Default Master Amenities if empty
  const [existingAmenities] = await p.query('SELECT COUNT(*) as cnt FROM amenities');
  if (existingAmenities[0].cnt === 0) {
    await p.query(`
      INSERT INTO amenities (name, icon) VALUES
        ('AC', 'bi-snow'),
        ('TV', 'bi-tv'),
        ('WiFi', 'bi-wifi'),
        ('Mini Bar', 'bi-cup-straw'),
        ('Balcony', 'bi-house-heart'),
        ('Hot Water', 'bi-water'),
        ('King Bed', 'bi-moon-stars'),
        ('Queen Bed', 'bi-moon'),
        ('Ceiling Fan', 'bi-fan'),
        ('Room Service', 'bi-bell'),
        ('Attached Bath', 'bi-droplet'),
        ('Work Desk', 'bi-laptop'),
        ('Parking', 'bi-p-circle')
    `);
  }

  // 3. Seed Administrator User (Only Admin role exists for management portal)
  const [existingUsers] = await p.query('SELECT COUNT(*) as cnt FROM users');
  if (existingUsers[0].cnt === 0) {
    const initial = process.env.MASTER_ADMIN_INITIAL_PASSWORD;
    if (!initial) throw Error('Set MASTER_ADMIN_INITIAL_PASSWORD for the first start of an empty database.');
    await p.query("INSERT INTO users (username,password,full_name,role) VALUES ('admin',?,'Lodge Administrator','admin')",
      [await hashPassword(initial)]);
  }

  // 4. Seed Rooms if empty
  const [existingRooms] = await p.query('SELECT COUNT(*) as cnt FROM rooms');
  if (existingRooms[0].cnt === 0) {
    const roomsData = [
      // Floor 1
      ['101', 'Single Room', 1, 1, 1800.00, 1890.00, 1, '["Free High-speed Wi-Fi", "AC", "Attached Bath", "TV"]', 'vacant', null, null, 0],
      ['102', 'Single Room', 0, 1, 1000.00, 1050.00, 1, '["Free Wi-Fi", "Ceiling Fan", "Attached Bath"]', 'vacant', null, null, 0],
      ['103', 'Double Room', 1, 1, 2300.00, 2415.00, 2, '["AC", "King Bed", "Hot Water", "Smart TV", "Room Service"]', 'occupied', null, null, 0],
      ['104', 'Double Room', 0, 1, 1600.00, 1680.00, 2, '["Ceiling Fan", "Queen Bed", "Attached Bath"]', 'vacant', null, null, 0],

      // Floor 2
      ['201', 'Single Room', 1, 2, 1800.00, 1890.00, 1, '["AC", "TV", "Attached Bath"]', 'maintenance', 'AC Compressor & Cooling Filter Servicing', '2026-11-13 18:00:00', 850.00],
      ['202', 'Single Room', 0, 2, 1000.00, 1050.00, 1, '["Free Wi-Fi", "Ceiling Fan", "Attached Bath"]', 'vacant', null, null, 0],
      ['203', 'Double Room', 1, 2, 2300.00, 2415.00, 2, '["AC", "Balcony View", "Smart TV", "Hot Water"]', 'occupied', null, null, 0],
      ['204', 'Double Room', 0, 2, 1600.00, 1680.00, 2, '["Ceiling Fan", "Queen Bed", "Attached Bath"]', 'vacant', null, null, 0],

      // Floor 3
      ['301', 'Single Room', 1, 3, 1800.00, 1890.00, 1, '["AC", "Work Desk", "Free Wi-Fi", "Attached Bath"]', 'vacant', null, null, 0],
      ['302', 'Double Room', 1, 3, 2300.00, 2415.00, 2, '["AC", "King Bed", "Mini Bar", "City View"]', 'vacant', null, null, 0]
    ];

      for (const r of roomsData) {
        await p.query(`
          INSERT INTO rooms (
            room_number, room_type, is_ac, floor, price_per_night, total_price,
            max_occupancy, amenities, status, maintenance_reason, maintenance_ready_by, maintenance_cost
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, r);
      }
    }

  // 4b. Expand mock inventory cleanly to 500 rooms (Floors 1-10 × 50 rooms: 101..150 to 1001..1050)
  await seed500MockRooms(p, { force: false });

  // 4c. Sync master floors rows for all active room floor numbers
  await p.query(`
    INSERT IGNORE INTO floors (floor_number, floor_name, is_active, is_deleted)
    SELECT DISTINCT floor, CONCAT('Floor ', floor), 1, 0
    FROM rooms
    WHERE (is_deleted = 0 OR is_deleted IS NULL)
    ORDER BY floor ASC
  `);

  // 5. Seed Guests and Bookings if empty
  const [existingGuests] = await p.query('SELECT COUNT(*) as cnt FROM guests');
  if (existingGuests[0].cnt === 0) {
    await p.query(`
      INSERT INTO guests (full_name, aadhar_number, phone, email, address, nationality) VALUES
        ('Rajesh Kumar', '452178963214', '9845012345', 'rajesh.k@gmail.com', '12 Anna Nagar, Chennai', 'Indian'),
        ('Priya Sharma', '895623147895', '9820123456', 'priya.s@yahoo.com', '45 Brigade Road, Bangalore', 'Indian'),
        ('Amit Patel', '123456789012', '9712345678', 'amit.patel@outlook.com', '78 Ashram Road, Ahmedabad', 'Indian')
    `);

    // Add active bookings matching the rooms:
    // Room 103 (Double AC): 2300 + 115 tax = 2415 * 2 nights = 4830
    // Room 203 (Double AC): 2300 + 115 tax = 2415 * 3 nights = 7245
    // Confirmed future booking: Room 101: 1890 * 2 nights = 3780
    await p.query(`
      INSERT INTO bookings (
        booking_id, guest_id, room_id, check_in_date, check_out_date,
        actual_check_in, num_guests, has_extra_bed, base_amount, cgst_amount, sgst_amount, total_amount, advance_paid, status, source
      ) VALUES
        ('BK-20261110-001', 1, 3, '2026-11-10', '2026-11-12', '2026-11-10 14:30:00', 2, 0, 4600.00, 115.00, 115.00, 4830.00, 4830.00, 'checked_in', 'front_desk'),
        ('BK-20261111-002', 2, 7, '2026-11-11', '2026-11-14', '2026-11-11 12:15:00', 2, 1, 6900.00, 202.50, 202.50, 8505.00, 8505.00, 'checked_in', 'online'),
        ('BK-20261112-003', 3, 1, '2026-11-15', '2026-11-17', NULL, 1, 0, 3600.00, 90.00, 90.00, 3780.00, 1000.00, 'confirmed', 'online')
    `);
  }

  // 6. Seed Expenses if empty
  const [existingExp] = await p.query('SELECT COUNT(*) as cnt FROM expenses');
  if (existingExp[0].cnt === 0) {
    await p.query(`
      INSERT INTO expenses (expense_date, category, title, amount, payment_method, room_id, notes) VALUES
        ('2026-11-08', 'Utilities', 'Monthly Commercial Electricity Bill', 4200.00, 'Online/UPI', NULL, 'TNEB Bill Nov 2026'),
        ('2026-11-09', 'Supplies', 'Lodge Linen & Guest Toiletries Restock', 2150.00, 'Cash', NULL, '50 bath towels & soaps'),
        ('2026-11-10', 'Repairs', 'Repair Room 201: AC Compressor Filter', 850.00, 'Cash', 5, 'Serviced by CoolAir Tech'),
        ('2026-11-11', 'Housekeeping', 'Daily Housekeeping Disinfectants & Detergents', 650.00, 'Cash', NULL, 'Phenyl & Lysol bulk pack')
    `);
  }
}

async function seed500MockRooms(p, { force = false } = {}) {
  if (!force) {
    const [flagRows] = await p.query("SELECT value_text FROM settings WHERE key_name = 'mock_500_seeded'");
    if (flagRows.length > 0 && flagRows[0].value_text === 'true') {
      const [cntRows] = await p.query('SELECT COUNT(*) as cnt FROM rooms WHERE (is_deleted = 0 OR is_deleted IS NULL)');
      if (cntRows[0].cnt >= 500) return { inserted: 0, total: cntRows[0].cnt };
    }
  }

  const templates = [
    {
      room_type: 'Single Room',
      is_ac: 1,
      price: 1800.00,
      total: 1890.00,
      max_occ: 1,
      amenities: '["Free High-speed Wi-Fi", "AC", "Attached Bath", "TV"]'
    },
    {
      room_type: 'Single Room',
      is_ac: 0,
      price: 1000.00,
      total: 1050.00,
      max_occ: 1,
      amenities: '["Free Wi-Fi", "Ceiling Fan", "Attached Bath"]'
    },
    {
      room_type: 'Double Room',
      is_ac: 1,
      price: 2300.00,
      total: 2415.00,
      max_occ: 2,
      amenities: '["AC", "King Bed", "Hot Water", "Smart TV", "Room Service"]'
    },
    {
      room_type: 'Double Room',
      is_ac: 0,
      price: 1600.00,
      total: 1680.00,
      max_occ: 2,
      amenities: '["Ceiling Fan", "Queen Bed", "Attached Bath"]'
    }
  ];

  const maintReasons = [
    'AC Filter & Coil Servicing',
    'Plumbing & Hot Water Valve Check',
    'Deep Coastal Sanitization & Touch-Up'
  ];

  const batchValues = [];
  for (let floor = 1; floor <= 10; floor++) {
    for (let idx = 1; idx <= 50; idx++) {
      const roomNum = String(floor * 100 + idx);
      // Match 101..104 pattern cleanly, deterministic mix for 500 rooms
      const tmpl = templates[(idx - 1 + (floor - 1) * 2) % 4];
      const seed = (floor * 31 + idx * 17) % 100;
      const isMaint = seed < 5 && !(floor === 1 && idx <= 4);
      const status = isMaint ? 'maintenance' : 'vacant';
      const maintReason = isMaint ? maintReasons[(floor + idx) % maintReasons.length] : null;
      const maintReadyBy = isMaint ? '2026-11-28 18:00:00' : null;
      const maintCost = isMaint ? 450.00 : 0;

      batchValues.push([
        roomNum,
        tmpl.room_type,
        tmpl.is_ac,
        floor,
        tmpl.price,
        tmpl.total,
        tmpl.max_occ,
        tmpl.amenities,
        status,
        maintReason,
        maintReadyBy,
        maintCost
      ]);
    }
  }

  const [res] = await p.query(`
    INSERT IGNORE INTO rooms (
      room_number, room_type, is_ac, floor, price_per_night, total_price,
      max_occupancy, amenities, status, maintenance_reason, maintenance_ready_by, maintenance_cost
    ) VALUES ?
  `, [batchValues]);

  await p.query(
    "INSERT INTO settings (key_name, value_text) VALUES ('mock_500_seeded', 'true') ON DUPLICATE KEY UPDATE value_text = 'true'"
  );

  const [cntRows] = await p.query('SELECT COUNT(*) as cnt FROM rooms WHERE (is_deleted = 0 OR is_deleted IS NULL)');
  return { inserted: res.affectedRows || 0, total: cntRows[0].cnt };
}

module.exports = { getPool, seed500MockRooms };
