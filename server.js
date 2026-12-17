const express = require('express');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, initDatabase, hashPassword, verifyPassword } = require('./db');

initDatabase();

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'cleanwater-watch-local-dev-secret-key';
const COOKIE_NAME = 'cw_session';

const WARDS = [
  'Ward 1 - Gandhi Chowk',
  'Ward 2 - Civil Lines',
  'Ward 3 - Patel Nagar',
  'Ward 4 - Shastri Nagar',
  'Ward 5 - Lakeview',
  'Ward 6 - Station Road',
  'Ward 7 - Nehru Colony'
];

const DEPARTMENTS = [...WARDS, 'Municipal Water Board'];

const SOURCE_TYPES = [
  'Municipal Tap',
  'Community Borewell',
  'Public Handpump',
  'Storage Tank',
  'Local Stream/River'
];

const ISSUE_TYPES = [
  'Cloudy / Muddy Water',
  'Foul Odor / Taste',
  'Suspected Contamination',
  'Sewage Mixing',
  'Pipeline Leakage',
  'Low Pressure / No Supply'
];

const GUIDELINES = {
  'Cloudy / Muddy Water': {
    riskLevel: 'Moderate to High',
    immediateAction: 'Let water settle in a clean covered vessel for 30 minutes, decant the clear top layer, filter through a clean cloth or candle filter, and bring to a rolling boil for at least 1 minute before drinking.',
    avoid: 'Do not use cloudy water directly for infant formula, washing raw vegetables, or brushing teeth.',
    resourceTip: 'Request municipal main-line flushing if turbidity persists across multiple taps on your street.'
  },
  'Foul Odor / Taste': {
    riskLevel: 'Moderate to High',
    immediateAction: 'Stop using the source for drinking until tested. Boil and use activated carbon filtration if no alternate supply is available, or switch to bottled/tanker water.',
    avoid: 'Avoid boiling water if a chemical or fuel-like odor is suspected, as vapors can concentrate indoors—ventilate and switch sources immediately.',
    resourceTip: 'Collect a clean 500 ml sample in a rinsed glass bottle for municipal water lab testing.'
  },
  'Suspected Contamination': {
    riskLevel: 'High',
    immediateAction: 'Discontinue drinking immediately. Use boiled water (rolling boil for 1–3 minutes) or chlorine tablets (1 tablet per 20 L, wait 30 minutes) from an alternate safe source.',
    avoid: 'Do not give untreated water to children, elderly residents, or immunocompromised individuals.',
    resourceTip: 'Check Ward overhead tank cleaning schedules and notify neighbors sharing the same line.'
  },
  'Sewage Mixing': {
    riskLevel: 'Critical',
    immediateAction: 'Shut off the household inlet valve immediately. Do not consume or cook with this water even after boiling. Switch to emergency municipal water tanker supply.',
    avoid: 'Avoid skin contact if dark foam or strong sewage smell is present; disinfect affected storage containers with dilute bleach.',
    resourceTip: 'Call the Municipal Emergency Water Desk (1916 / local helpline) quoting your ticket code for immediate line isolation.'
  },
  'Pipeline Leakage': {
    riskLevel: 'Low to Moderate',
    immediateAction: 'Check nearby taps for sudden pressure drop or silt, as negative pressure in leaking pipes can draw groundwater inward. Boil drinking water as a precaution until repaired.',
    avoid: 'Avoid drawing water during the first 10 minutes after supply resumes following a repair.',
    resourceTip: 'Mark the exact road joint or landmark so repair crews can locate the leak quickly.'
  },
  'Low Pressure / No Supply': {
    riskLevel: 'Low',
    immediateAction: 'Coordinate with neighbors to confirm whether the issue is street-wide or limited to a single service connection. Store safe drinking water cleanly in covered food-grade containers.',
    avoid: 'Avoid connecting suction pumps directly to municipal supply lines, which can pull contaminants into neighboring pipes.',
    resourceTip: 'Refer to your Ward tanker schedule for temporary drinking water distribution.'
  }
};

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function signSession(payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.userId !== 'number') return null;
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function setSessionCookie(res, userId) {
  const token = signSession({
    userId,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000
  });
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 60 * 60}`
  );
}

function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

function attachUser(req, _res, next) {
  const cookies = parseCookies(req.headers.cookie);
  const session = verifySession(cookies[COOKIE_NAME]);
  if (session) {
    const user = db
      .prepare('SELECT id, name, email, role, ward, created_at FROM users WHERE id = ?')
      .get(session.userId);
    req.user = user || null;
  } else {
    req.user = null;
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to perform this action.' });
  }
  next();
}

function requireInspector(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.user.role !== 'inspector') {
    return res.status(403).json({ error: 'Only municipal inspectors can update report status.' });
  }
  next();
}

app.use(attachUser);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'CleanWater Watch', timestamp: new Date().toISOString() });
});

app.get('/api/meta', (_req, res) => {
  res.json({ wards: WARDS, departments: DEPARTMENTS, sourceTypes: SOURCE_TYPES, issueTypes: ISSUE_TYPES });
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.user });
});

app.patch('/api/auth/profile', requireAuth, (req, res) => {
  const { name, email, ward, new_password } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanWard = typeof ward === 'string' ? ward.trim() : '';
  const allowedWards = req.user.role === 'inspector' ? DEPARTMENTS : WARDS;

  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (!allowedWards.includes(cleanWard)) {
    return res.status(400).json({ error: 'Please select a valid ward or department.' });
  }
  if (typeof new_password === 'string' && new_password.length > 0 && new_password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  const emailTaken = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(cleanEmail, req.user.id);
  if (emailTaken) {
    return res.status(409).json({ error: 'Another account already uses this email address.' });
  }

  if (typeof new_password === 'string' && new_password.length >= 6) {
    db.prepare('UPDATE users SET name = ?, email = ?, ward = ?, password_hash = ? WHERE id = ?').run(
      cleanName,
      cleanEmail,
      cleanWard,
      hashPassword(new_password),
      req.user.id
    );
  } else {
    db.prepare('UPDATE users SET name = ?, email = ?, ward = ? WHERE id = ?').run(
      cleanName,
      cleanEmail,
      cleanWard,
      req.user.id
    );
  }

  db.prepare('UPDATE reports SET reporter_name = ? WHERE user_id = ?').run(cleanName, req.user.id);

  const updatedUser = db
    .prepare('SELECT id, name, email, role, ward, created_at FROM users WHERE id = ?')
    .get(req.user.id);

  res.json({ user: updatedUser });
});

app.get('/api/users', requireAuth, (req, res) => {
  const rows = db
    .prepare(`
      SELECT id, name, email, role, ward, created_at
      FROM users
      ORDER BY CASE role WHEN 'inspector' THEN 1 ELSE 2 END, name ASC
    `)
    .all();

  const users = rows.map((u) => ({
    ...u,
    email:
      req.user.role === 'inspector' || u.id === req.user.id || u.role === 'inspector'
        ? u.email
        : 'Protected (Citizen)'
  }));

  res.json({ users });
});

app.patch('/api/users/:id', requireInspector, (req, res) => {
  const targetId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!existing) {
    return res.status(404).json({ error: 'User account not found.' });
  }

  const { name, email, role, ward, new_password } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanRole = role === 'inspector' ? 'inspector' : role === 'citizen' ? 'citizen' : '';
  const cleanWard = typeof ward === 'string' ? ward.trim() : '';

  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (!cleanRole) {
    return res.status(400).json({ error: 'Role must be citizen or inspector.' });
  }
  if (!DEPARTMENTS.includes(cleanWard)) {
    return res.status(400).json({ error: 'Please select a valid ward or department.' });
  }
  if (typeof new_password === 'string' && new_password.length > 0 && new_password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  if (existing.role === 'inspector' && cleanRole !== 'inspector') {
    const inspectorCount = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'inspector'")
      .get().count;
    if (inspectorCount <= 1) {
      return res.status(400).json({ error: 'At least one inspector account must remain active.' });
    }
  }

  const emailTaken = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(cleanEmail, targetId);
  if (emailTaken) {
    return res.status(409).json({ error: 'Another account already uses this email address.' });
  }

  if (typeof new_password === 'string' && new_password.length >= 6) {
    db.prepare(
      'UPDATE users SET name = ?, email = ?, role = ?, ward = ?, password_hash = ? WHERE id = ?'
    ).run(cleanName, cleanEmail, cleanRole, cleanWard, hashPassword(new_password), targetId);
  } else {
    db.prepare('UPDATE users SET name = ?, email = ?, role = ?, ward = ? WHERE id = ?').run(
      cleanName,
      cleanEmail,
      cleanRole,
      cleanWard,
      targetId
    );
  }

  db.prepare('UPDATE reports SET reporter_name = ? WHERE user_id = ?').run(cleanName, targetId);

  const updated = db
    .prepare('SELECT id, name, email, role, ward, created_at FROM users WHERE id = ?')
    .get(targetId);

  res.json({ user: updated });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, ward } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanWard = typeof ward === 'string' ? ward.trim() : '';

  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (!WARDS.includes(cleanWard)) {
    return res.status(400).json({ error: 'Please select a valid ward.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passwordHash = hashPassword(password);
  const result = db
    .prepare('INSERT INTO users (name, email, password_hash, role, ward) VALUES (?, ?, ?, ?, ?)')
    .run(cleanName, cleanEmail, passwordHash, 'citizen', cleanWard);

  const user = db
    .prepare('SELECT id, name, email, role, ward, created_at FROM users WHERE id = ?')
    .get(result.lastInsertRowid);

  setSessionCookie(res, user.id);
  res.status(201).json({ user });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!cleanEmail || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const row = db
    .prepare('SELECT id, name, email, password_hash, role, ward, created_at FROM users WHERE email = ?')
    .get(cleanEmail);

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  setSessionCookie(res, row.id);
  const { password_hash: _ignored, ...user } = row;
  res.json({ user });
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/dashboard', (_req, res) => {
  const summary = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'Inspecting' THEN 1 ELSE 0 END) AS inspecting,
        SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) AS resolved,
        SUM(CASE WHEN severity = 'High' AND status != 'Resolved' THEN 1 ELSE 0 END) AS highActive
      FROM reports
    `)
    .get();

  const byWard = db
    .prepare(`
      SELECT
        ward,
        COUNT(*) AS total,
        SUM(CASE WHEN status != 'Resolved' THEN 1 ELSE 0 END) AS active
      FROM reports
      GROUP BY ward
      ORDER BY active DESC, total DESC
    `)
    .all();

  const byIssue = db
    .prepare(`
      SELECT issue_type, COUNT(*) AS total
      FROM reports
      GROUP BY issue_type
      ORDER BY total DESC
    `)
    .all();

  const recentReports = db
    .prepare(`
      SELECT id, ticket_code, ward, location_detail, issue_type, severity, status, confirmations, updated_at
      FROM reports
      ORDER BY datetime(created_at) DESC, id DESC
      LIMIT 5
    `)
    .all();

  res.json({
    summary: {
      total: summary.total || 0,
      pending: summary.pending || 0,
      inspecting: summary.inspecting || 0,
      resolved: summary.resolved || 0,
      highActive: summary.highActive || 0
    },
    byWard,
    byIssue,
    recentReports
  });
});

app.get('/api/reports', (req, res) => {
  const { ward, status, severity, search, mine } = req.query;
  const conditions = [];
  const params = [];

  if (ward && ward !== 'All') {
    conditions.push('r.ward = ?');
    params.push(ward);
  }
  if (status && status !== 'All') {
    conditions.push('r.status = ?');
    params.push(status);
  }
  if (severity && severity !== 'All') {
    conditions.push('r.severity = ?');
    params.push(severity);
  }
  if (mine === 'true' && req.user) {
    conditions.push('r.user_id = ?');
    params.push(req.user.id);
  }
  if (search && typeof search === 'string' && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(r.ticket_code LIKE ? OR r.location_detail LIKE ? OR r.description LIKE ? OR r.issue_type LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const userId = req.user ? req.user.id : -1;

  const rows = db
    .prepare(`
      SELECT
        r.*,
        EXISTS(
          SELECT 1 FROM report_confirmations rc
          WHERE rc.report_id = r.id AND rc.user_id = ?
        ) AS user_confirmed
      FROM reports r
      ${whereClause}
      ORDER BY
        CASE r.status WHEN 'Pending' THEN 1 WHEN 'Inspecting' THEN 2 ELSE 3 END,
        datetime(r.created_at) DESC,
        r.id DESC
    `)
    .all(userId, ...params);

  const formatted = rows.map((row) => ({
    ...row,
    user_confirmed: Boolean(row.user_confirmed),
    guideline: GUIDELINES[row.issue_type] || null
  }));

  res.json({ reports: formatted });
});

app.post('/api/reports', requireAuth, (req, res) => {
  const { ward, location_detail, source_type, issue_type, severity, description } = req.body || {};

  const cleanLocation = typeof location_detail === 'string' ? location_detail.trim() : '';
  const cleanDescription = typeof description === 'string' ? description.trim() : '';

  if (!WARDS.includes(ward)) {
    return res.status(400).json({ error: 'Please select a valid ward.' });
  }
  if (cleanLocation.length < 4) {
    return res.status(400).json({ error: 'Please enter a specific landmark or street location.' });
  }
  if (!SOURCE_TYPES.includes(source_type)) {
    return res.status(400).json({ error: 'Please select a valid water source type.' });
  }
  if (!ISSUE_TYPES.includes(issue_type)) {
    return res.status(400).json({ error: 'Please select a valid issue type.' });
  }
  if (!['Low', 'Medium', 'High'].includes(severity)) {
    return res.status(400).json({ error: 'Please select severity (Low, Medium, or High).' });
  }
  if (cleanDescription.length < 10) {
    return res.status(400).json({ error: 'Please provide a brief description (at least 10 characters).' });
  }

  const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM reports').get();
  const ticketCode = `CW-${1001 + maxRow.maxId}`;
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const result = db
    .prepare(`
      INSERT INTO reports (
        ticket_code, user_id, reporter_name, ward, location_detail,
        source_type, issue_type, severity, description, status,
        inspector_note, confirmations, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', '', 1, ?, ?)
    `)
    .run(
      ticketCode,
      req.user.id,
      req.user.name,
      ward,
      cleanLocation,
      source_type,
      issue_type,
      severity,
      cleanDescription,
      now,
      now
    );

  db.prepare('INSERT OR IGNORE INTO report_confirmations (report_id, user_id) VALUES (?, ?)').run(
    result.lastInsertRowid,
    req.user.id
  );

  const created = db.prepare('SELECT * FROM reports WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({
    report: {
      ...created,
      user_confirmed: true,
      guideline: GUIDELINES[issue_type] || null
    }
  });
});

app.post('/api/reports/:id/confirm', requireAuth, (req, res) => {
  const reportId = Number(req.params.id);
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
  if (!report) {
    return res.status(404).json({ error: 'Report not found.' });
  }

  const existing = db
    .prepare('SELECT 1 FROM report_confirmations WHERE report_id = ? AND user_id = ?')
    .get(reportId, req.user.id);

  if (existing) {
    db.prepare('DELETE FROM report_confirmations WHERE report_id = ? AND user_id = ?').run(
      reportId,
      req.user.id
    );
    db.prepare('UPDATE reports SET confirmations = MAX(1, confirmations - 1) WHERE id = ?').run(reportId);
  } else {
    db.prepare('INSERT INTO report_confirmations (report_id, user_id) VALUES (?, ?)').run(
      reportId,
      req.user.id
    );
    db.prepare('UPDATE reports SET confirmations = confirmations + 1 WHERE id = ?').run(reportId);
  }

  const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
  res.json({
    report: {
      ...updated,
      user_confirmed: !existing
    }
  });
});

app.patch('/api/reports/:id/status', requireInspector, (req, res) => {
  const reportId = Number(req.params.id);
  const { status, inspector_note } = req.body || {};

  if (!['Pending', 'Inspecting', 'Resolved'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status value.' });
  }

  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
  if (!report) {
    return res.status(404).json({ error: 'Report not found.' });
  }

  const cleanNote = typeof inspector_note === 'string' ? inspector_note.trim() : '';
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

  db.prepare('UPDATE reports SET status = ?, inspector_note = ?, updated_at = ? WHERE id = ?').run(
    status,
    cleanNote,
    now,
    reportId
  );

  const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
  res.json({ report: updated });
});

app.delete('/api/reports/:id', requireAuth, (req, res) => {
  const reportId = Number(req.params.id);
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
  if (!report) {
    return res.status(404).json({ error: 'Report not found.' });
  }

  const isOwnerPending = report.user_id === req.user.id && report.status === 'Pending';
  if (req.user.role !== 'inspector' && !isOwnerPending) {
    return res.status(403).json({ error: 'You can only delete your own pending reports.' });
  }

  db.prepare('DELETE FROM reports WHERE id = ?').run(reportId);
  res.json({ ok: true });
});

app.get('/api/guidelines', (_req, res) => {
  res.json({
    guidelines: GUIDELINES,
    testingCenters: [
      { name: 'Central Municipal Water Testing Lab', address: '14 Civic Center Road, Ward 2', hours: 'Mon–Sat, 9:00 AM – 5:00 PM', phone: '011-2345-6701' },
      { name: 'North Zone Public Health Counter', address: 'Block C Community Hall, Ward 4', hours: 'Mon–Fri, 10:00 AM – 4:00 PM', phone: '011-2345-6744' },
      { name: '24x7 Emergency Water & Sanitation Helpline', address: 'Municipal Control Room', hours: '24 Hours', phone: '1916 (Toll-Free)' }
    ]
  });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`CleanWater Watch server running at http://localhost:${PORT}`);
  });
}

module.exports = app;
