const { getDb } = require('./database');

async function seedData() {
  const db = getDb();

  // Seed Default Users (Admin and Staff)
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (userCount === 0) {
    const insertUser = db.prepare('INSERT INTO users (username, password, full_name, role) VALUES (?, ?, ?, ?)');
    const initial = process.env.MASTER_ADMIN_INITIAL_PASSWORD;
    if (!initial) throw Error('Set MASTER_ADMIN_INITIAL_PASSWORD before seeding an empty database.');
    insertUser.run('admin', await require('../utils/password').hashPassword(initial), 'Lodge Administrator', 'admin');
    insertUser.run('staff', 'staff123', 'Front Desk Assistant', 'staff');
  }

  // Check if guests already exist
  const guestCount = db.prepare('SELECT COUNT(*) as count FROM guests').get().count;
  if (guestCount > 0) {
    console.log('Database already has guest/booking data.');
    return;
  }

  console.log('Seeding guests and bookings...');

  // Seed guests
  const insertGuest = db.prepare(`
    INSERT INTO guests (full_name, aadhar_number, phone, email, address, city, state, pincode, gender, nationality)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const guests = [
    ['Rajesh Kumar', '123456789012', '9876543210', 'rajesh.kumar@example.com', '12 MG Road', 'Bengaluru', 'Karnataka', '560001', 'Male', 'Indian'],
    ['Priya Sharma', '234567890123', '9812345678', 'priya.sharma@example.com', '45 Park Street', 'Kolkata', 'West Bengal', '700016', 'Female', 'Indian'],
    ['Amit Patel', '345678901234', '9723456789', 'amit.patel@example.com', '78 SG Highway', 'Ahmedabad', 'Gujarat', '380015', 'Male', 'Indian'],
    ['Sneha Rao', '456789012345', '9634567890', 'sneha.rao@example.com', '89 Jubilee Hills', 'Hyderabad', 'Telangana', '500033', 'Female', 'Indian'],
    ['Vikram Singh', '567890123456', '9545678901', 'vikram.singh@example.com', '102 Civil Lines', 'Jaipur', 'Rajasthan', '302006', 'Male', 'Indian']
  ];

  const guestIds = [];
  for (const g of guests) {
    const res = insertGuest.run(...g);
    guestIds.push(res.lastInsertRowid);
  }

  // Today's date string YYYY-MM-DD
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 2);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);

  const nextWeek = new Date(now);
  nextWeek.setDate(nextWeek.getDate() + 5);
  const nextWeekStr = nextWeek.toISOString().slice(0, 10);

  // Insert Bookings (Total = ₹31,500, Checked In = 2, Confirmed = 1)
  const insertBooking = db.prepare(`
    INSERT INTO bookings (
      booking_id, guest_id, room_id, check_in_date, check_out_date,
      actual_check_in, actual_check_out, num_guests, total_amount, advance_paid,
      status, purpose_of_visit, id_proof_type, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Booking 1: Checked in Room 101 (Rajesh Kumar, ₹4,500)
  insertBooking.run(
    'BK-20261110-001', guestIds[0], 1, yesterdayStr, tomorrowStr,
    new Date(yesterday).toISOString(), null, 1, 4500, 4500,
    'checked_in', 'Business meeting', 'Aadhar', 'Late check-in requested'
  );
  db.prepare("UPDATE rooms SET status = 'occupied' WHERE id = 1").run();

  // Booking 2: Checked in Room 202 (Priya Sharma, ₹9,000)
  insertBooking.run(
    'BK-20261111-002', guestIds[1], 6, todayStr, tomorrowStr,
    new Date().toISOString(), null, 2, 9000, 5000,
    'checked_in', 'Vacation', 'Aadhar', 'Requested extra pillows'
  );
  db.prepare("UPDATE rooms SET status = 'occupied' WHERE id = 6").run();

  // Booking 3: Confirmed for Room 301 (Amit Patel, ₹18,000)
  insertBooking.run(
    'BK-20261112-003', guestIds[2], 8, tomorrowStr, nextWeekStr,
    null, null, 2, 18000, 6000,
    'confirmed', 'Leisure', 'Aadhar', 'VIP guest'
  );

  // Set Room 201 to Maintenance with reason, ready time, and repair cost
  const readyTomorrow = new Date(Date.now() + 18 * 3600000).toISOString().slice(0, 16);
  db.prepare(`
    UPDATE rooms SET 
      status = 'maintenance',
      maintenance_reason = 'AC Leakage & Filter Replacement',
      maintenance_ready_by = ?,
      maintenance_cost = 1200
    WHERE id = 5
  `).run(readyTomorrow);

  // Seed Lodge Expenses
  const insertExpense = db.prepare(`
    INSERT INTO expenses (expense_date, category, title, amount, payment_method, room_id, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const expenses = [
    [todayStr, 'Repairs', 'AC Repair Room 201 (Leakage & Filter)', 1200, 'UPI', 5, 'Technician: Urban Company'],
    [yesterdayStr, 'Utilities', 'Commercial Electricity Bill (BESCOM)', 3500, 'Bank Transfer', null, 'October billing cycle'],
    [yesterdayStr, 'Supplies', 'Hotel Toiletries, Soap & Shampoo Bulk Pack', 1800, 'Cash', null, 'Supplier: Metro Cash & Carry'],
    [todayStr, 'Housekeeping', 'Laundry Detergents, Floor Cleaner & Mops', 650, 'Cash', null, 'Monthly replenishment'],
    [todayStr, 'Miscellaneous', 'Reception Tea, Coffee & Water Bottles', 850, 'UPI', null, 'Guest welcome refreshments']
  ];

  for (const exp of expenses) {
    insertExpense.run(...exp);
  }

  console.log('Seeding completed successfully with expenses & maintenance!');
}

if (require.main === module) {
  seedData();
}

module.exports = { seedData };
