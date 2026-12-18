const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'lodge.db');

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    initTables();
  }
  return db;
}

function initTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_number TEXT UNIQUE NOT NULL,
      room_type TEXT NOT NULL CHECK(room_type IN ('Single', 'Double', 'Suite', 'Deluxe')),
      floor INTEGER NOT NULL,
      price_per_night REAL NOT NULL,
      max_occupancy INTEGER DEFAULT 2,
      amenities TEXT,
      is_active INTEGER DEFAULT 1,
      status TEXT DEFAULT 'vacant' CHECK(status IN ('vacant', 'occupied', 'maintenance', 'cleaning')),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS guests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      aadhar_number TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      address TEXT,
      city TEXT,
      state TEXT,
      pincode TEXT,
      gender TEXT,
      nationality TEXT DEFAULT 'Indian',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id TEXT UNIQUE NOT NULL,
      guest_id INTEGER REFERENCES guests(id),
      room_id INTEGER REFERENCES rooms(id),
      check_in_date TEXT NOT NULL,
      check_out_date TEXT NOT NULL,
      actual_check_in TEXT,
      actual_check_out TEXT,
      num_guests INTEGER DEFAULT 1,
      total_amount REAL,
      advance_paid REAL DEFAULT 0,
      status TEXT DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'checked_in', 'checked_out', 'cancelled')),
      purpose_of_visit TEXT,
      id_proof_type TEXT DEFAULT 'Aadhar',
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('Maintenance', 'Repairs', 'Utilities', 'Housekeeping', 'Supplies', 'Staff/Salary', 'Miscellaneous')),
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_method TEXT DEFAULT 'Cash' CHECK(payment_method IN ('Cash', 'UPI', 'Bank Transfer', 'Card')),
      room_id INTEGER REFERENCES rooms(id),
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'staff')),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY DEFAULT 1,
      lodge_name TEXT DEFAULT 'LodgePro Luxury Stay',
      address TEXT DEFAULT '100 Outer Ring Road, Bengaluru, Karnataka',
      phone TEXT DEFAULT '+91 98765 43210',
      email TEXT DEFAULT 'contact@lodgepro.com',
      gstin TEXT DEFAULT '29ABCDE1234F1Z5',
      check_in_time TEXT DEFAULT '12:00 PM',
      check_out_time TEXT DEFAULT '11:00 AM',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Migration: add maintenance tracking columns to rooms if not present
  try { db.exec("ALTER TABLE rooms ADD COLUMN maintenance_reason TEXT;"); } catch {}
  try { db.exec("ALTER TABLE rooms ADD COLUMN maintenance_ready_by TEXT;"); } catch {}
  try { db.exec("ALTER TABLE rooms ADD COLUMN maintenance_cost REAL DEFAULT 0;"); } catch {}

  // Soft delete migrations: once entered, never permanently deleted in db!
  try { db.exec("ALTER TABLE rooms ADD COLUMN is_deleted INTEGER DEFAULT 0;"); } catch {}
  try { db.exec("ALTER TABLE rooms ADD COLUMN deleted_at TEXT;"); } catch {}
  try { db.exec("ALTER TABLE guests ADD COLUMN is_deleted INTEGER DEFAULT 0;"); } catch {}
  try { db.exec("ALTER TABLE guests ADD COLUMN deleted_at TEXT;"); } catch {}
  try { db.exec("ALTER TABLE bookings ADD COLUMN is_deleted INTEGER DEFAULT 0;"); } catch {}
  try { db.exec("ALTER TABLE bookings ADD COLUMN deleted_at TEXT;"); } catch {}
  try { db.exec("ALTER TABLE expenses ADD COLUMN is_deleted INTEGER DEFAULT 0;"); } catch {}
  try { db.exec("ALTER TABLE expenses ADD COLUMN deleted_at TEXT;"); } catch {}

  // Ensure default settings exist
  db.exec(`
    INSERT OR IGNORE INTO settings (id, lodge_name, address, phone, email, gstin, check_in_time, check_out_time)
    VALUES (1, 'LodgePro Luxury Stay', '100 Outer Ring Road, Bengaluru, Karnataka', '+91 98765 43210', 'contact@lodgepro.com', '29ABCDE1234F1Z5', '12:00 PM', '11:00 AM');
  `);
}

module.exports = { getDb };
