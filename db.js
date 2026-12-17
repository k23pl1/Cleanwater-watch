const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, 'cleanwater.db');
const db = new DatabaseSync(DB_PATH);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function initDatabase() {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'citizen' CHECK (role IN ('citizen', 'inspector')),
      ward TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT UNIQUE NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reporter_name TEXT NOT NULL,
      ward TEXT NOT NULL,
      location_detail TEXT NOT NULL,
      source_type TEXT NOT NULL,
      issue_type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High')),
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Inspecting', 'Resolved')),
      inspector_note TEXT NOT NULL DEFAULT '',
      confirmations INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_confirmations (
      report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (report_id, user_id)
    );
  `);

  seedInitialData();
}

function seedInitialData() {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, ward)
    VALUES (?, ?, ?, ?, ?)
  `);

  const citizenRes = insertUser.run(
    'Ananya Sharma',
    'ananya@example.com',
    hashPassword('citizen123'),
    'citizen',
    'Ward 4 - Shastri Nagar'
  );
  const volunteerRes = insertUser.run(
    'Rohit Verma',
    'rohit@example.com',
    hashPassword('citizen123'),
    'citizen',
    'Ward 2 - Civil Lines'
  );
  insertUser.run(
    'Dr. Meera Nair',
    'inspector@cleanwater.org',
    hashPassword('inspector123'),
    'inspector',
    'Municipal Water Board'
  );

  const insertReport = db.prepare(`
    INSERT INTO reports (
      ticket_code, user_id, reporter_name, ward, location_detail,
      source_type, issue_type, severity, description, status,
      inspector_note, confirmations, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedReports = [
    [
      'CW-1001',
      citizenRes.lastInsertRowid,
      'Ananya Sharma',
      'Ward 4 - Shastri Nagar',
      'Block B Lane 3, near Primary School',
      'Municipal Tap',
      'Cloudy / Muddy Water',
      'High',
      'Morning tap supply has been brownish and leaving fine silt at the bottom of buckets since yesterday evening.',
      'Inspecting',
      'Field team collected sample at Block B junction; main valve flushing scheduled at 4:00 PM.',
      14,
      '2026-12-13 08:15:00',
      '2026-12-14 11:20:00'
    ],
    [
      'CW-1002',
      volunteerRes.lastInsertRowid,
      'Rohit Verma',
      'Ward 2 - Civil Lines',
      'Opposite Old Bus Stand Handpump',
      'Public Handpump',
      'Foul Odor / Taste',
      'High',
      'Water carries a strong metallic and stale smell. Local shopkeepers noticed discoloration after recent rain.',
      'Pending',
      '',
      9,
      '2026-12-15 10:40:00',
      '2026-12-15 10:40:00'
    ],
    [
      'CW-1003',
      citizenRes.lastInsertRowid,
      'Ananya Sharma',
      'Ward 4 - Shastri Nagar',
      'Park Corner Overhead Tank',
      'Storage Tank',
      'Suspected Contamination',
      'Medium',
      'Tank lid appears damaged and birds have access near the top vent. Residents request cleaning and chlorination check.',
      'Resolved',
      'Tank drained, scrubbed, and super-chlorinated. New lockable lid installed; residual chlorine tested at 0.5 mg/L.',
      11,
      '2026-12-09 09:05:00',
      '2026-12-12 16:30:00'
    ],
    [
      'CW-1004',
      volunteerRes.lastInsertRowid,
      'Rohit Verma',
      'Ward 7 - Nehru Colony',
      'Gali No. 5, near Ration Depot',
      'Municipal Tap',
      'Sewage Mixing',
      'High',
      'Dark foam and foul drainage smell coming from low-lying tap connections whenever supply starts.',
      'Inspecting',
      'Urgent pipeline leak suspected next to storm drain. Supply isolated to Gali 5; water tanker dispatched.',
      19,
      '2026-12-14 07:30:00',
      '2026-12-16 09:10:00'
    ],
    [
      'CW-1005',
      null,
      'Kavita Joshi',
      'Ward 1 - Gandhi Chowk',
      'Market Road Sub-line',
      'Municipal Tap',
      'Pipeline Leakage',
      'Medium',
      'Continuous clean water leakage at the road joint causing waterlogging and pressure drop for nearby houses.',
      'Pending',
      '',
      6,
      '2026-12-15 17:15:00',
      '2026-12-15 17:15:00'
    ],
    [
      'CW-1006',
      null,
      'Suresh Patel',
      'Ward 5 - Lakeview',
      'East Bank Community Borewell',
      'Community Borewell',
      'Low Pressure / No Supply',
      'Low',
      'Pump motor runs intermittently and output has dropped by half over the past three days.',
      'Resolved',
      'Replaced worn starter capacitor and cleaned foot valve. Normal flow restored.',
      4,
      '2026-12-08 14:20:00',
      '2026-12-11 12:00:00'
    ],
    [
      'CW-1007',
      null,
      'Neha Gupta',
      'Ward 3 - Patel Nagar',
      'Canal Bridge Footpath',
      'Local Stream/River',
      'Suspected Contamination',
      'Medium',
      'Surface runoff from construction debris entering the stream channel used by livestock and nearby gardens.',
      'Pending',
      '',
      7,
      '2026-12-16 09:45:00',
      '2026-12-16 09:45:00'
    ]
  ];

  for (const row of seedReports) {
    insertReport.run(...row);
  }
}

module.exports = {
  db,
  initDatabase,
  hashPassword,
  verifyPassword
};
