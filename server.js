// Prakhar server: serves the app, and provides sign up / sign in with hashed passwords.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000, ROOT = __dirname;
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data'), UF = path.join(DATA, 'users.json');
const MIME = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' };
const NAME = /^[A-Za-z0-9_.-]{3,20}$/;
fs.mkdirSync(DATA, { recursive: true });

const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, h: crypto.scryptSync(pw, salt, 64).toString('hex') });
const verify = (pw, u) => crypto.timingSafeEqual(crypto.scryptSync(pw, u.salt, 64), Buffer.from(u.h, 'hex'));
let users = {};
try { users = JSON.parse(fs.readFileSync(UF, 'utf8')); } catch (e) {}
const save = () => fs.writeFileSync(UF, JSON.stringify(users, null, 1));
const codeFile = path.join(DATA, 'admin-code.txt');   // invite code needed for Admin sign up
let ADMIN_CODE = process.env.ADMIN_CODE;
if (!ADMIN_CODE) { try { ADMIN_CODE = fs.readFileSync(codeFile, 'utf8').trim(); } catch (e) { ADMIN_CODE = crypto.randomBytes(4).toString('hex'); fs.writeFileSync(codeFile, ADMIN_CODE); } }
console.log(process.env.ADMIN_CODE ? 'Admin invite code set from ADMIN_CODE.' : 'Admin invite code (needed for Admin sign up): ' + ADMIN_CODE);
// Optional: create or reset a ready-made admin account on every start (set ADMIN_USERNAME and ADMIN_PASSWORD in the host's environment)
if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
  const un = process.env.ADMIN_USERNAME, pw = process.env.ADMIN_PASSWORD;
  if (NAME.test(un) && pw.length >= 8) { users[un.toLowerCase()] = { username: un, role: 'Admin', ...hash(pw) }; save(); console.log('Admin account ready: ' + un); }
  else console.log('ADMIN_USERNAME / ADMIN_PASSWORD ignored: username needs 3-20 letters, numbers, . _ - and the password 8+ characters.');
}
const sessions = new Map(), tries = new Map();
// Stage 2/3 storage: saved history, share links, device keys, hardware readings (small JSON files in data/)
const load = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
const store = (f, o) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(o));
let history = load('history.json', []), shares = load('shares.json', {}), dev = load('device.json', {}), live = load('readings.json', {});
const MAX_ROWS = 20000, PLANTS = 3, isOp = u => u.role === 'Operator' || u.role === 'Admin';
const okNum = (v, hi) => Number.isFinite(v) && v >= 0 && v <= hi;

const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((ok, no) => {
  let d = ''; req.on('data', c => { d += c; if (d.length > 10000) { req.destroy(); no(new Error('Request too large')); } });
  req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch (e) { no(new Error('Bad request')); } });
});
const who = req => { const t = (req.headers.authorization || '').replace('Bearer ', ''); const k = sessions.get(t); return k && users[k] ? { t, u: users[k] } : null; };
const newSession = u => { const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, u.username.toLowerCase()); return { token: t, user: u.username, role: u.role }; };

async function api(req, res, p) {
  try {
    if (req.method === 'POST' && (p === 'signup' || p === 'login')) {
      const ip = req.socket.remoteAddress, t = tries.get(ip) || { n: 0, at: Date.now() };
      if (Date.now() - t.at > 60000) { t.n = 0; t.at = Date.now(); }
      if (++t.n > 10) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });
      tries.set(ip, t);
      const { username, password, adminCode } = await readBody(req);
      if (typeof username !== 'string' || typeof password !== 'string' || !NAME.test(username)) return send(res, 400, { error: 'Username must be 3-20 letters, numbers, dot, dash or underscore.' });
      const key = username.toLowerCase();
      if (p === 'signup') {
        if (password.length < 8 || password.length > 100) return send(res, 400, { error: 'Password must be 8 to 100 characters.' });
        if (users[key]) return send(res, 409, { error: 'That username is taken.' });
        const wantsAdmin = typeof adminCode === 'string' && adminCode.length > 0;
        if (wantsAdmin && adminCode !== ADMIN_CODE) return send(res, 403, { error: 'That admin code is not correct.' });
        users[key] = { username, role: wantsAdmin ? 'Admin' : 'Viewer', ...hash(password) }; save();
        return send(res, 200, newSession(users[key]));
      }
      if (!users[key] || !verify(password, users[key])) return send(res, 401, { error: 'Wrong username or password.' });
      return send(res, 200, newSession(users[key]));
    }
    if (p.startsWith('shared/') && req.method === 'GET') { const r = shares[p.slice(7)]; return r ? send(res, 200, r) : send(res, 404, { error: 'This link is not valid.' }); }
    if (p === 'ingest' && req.method === 'POST') {             // ESP32 posts: {plant:0, solar:12.3, wind:3.1, load:9.8, soc:64}
      if (!dev.key || req.headers['x-device-key'] !== dev.key) return send(res, 401, { error: 'Bad device key.' });
      const b = await readBody(req);
      if (!Number.isInteger(b.plant) || b.plant < 0 || b.plant >= PLANTS || !okNum(b.solar, 500) || !okNum(b.wind, 500) || !okNum(b.load, 500) || (b.soc !== undefined && !okNum(b.soc, 100))) return send(res, 400, { error: 'Reading out of range or missing: need plant, solar, wind, load (kW).' });
      live[b.plant] = { ts: Date.now(), solar: b.solar, wind: b.wind, load: b.load, soc: b.soc ?? null }; store('readings.json', live);
      return send(res, 200, { ok: true });
    }
    const me = who(req);
    if (p === 'logout' && req.method === 'POST') { if (me) sessions.delete(me.t); return send(res, 200, {}); }
    if (!me) return send(res, 401, { error: 'Please sign in.' });
    if (p === 'me') return send(res, 200, { user: me.u.username, role: me.u.role });
    if (p === 'request-operator' && req.method === 'POST') { if (me.u.role === 'Viewer') { me.u.requested = true; save(); } return send(res, 200, {}); }
    if (p === 'password' && req.method === 'POST') {
      const { oldPassword, newPassword } = await readBody(req);
      if (typeof oldPassword !== 'string' || typeof newPassword !== 'string' || !verify(oldPassword, me.u)) return send(res, 401, { error: 'Current password is wrong.' });
      if (newPassword.length < 8 || newPassword.length > 100) return send(res, 400, { error: 'New password must be 8 to 100 characters.' });
      Object.assign(me.u, hash(newPassword)); save();
      for (const [t, k] of sessions) if (k === me.u.username.toLowerCase() && t !== me.t) sessions.delete(t);   // sign out other devices
      return send(res, 200, {});
    }
    if (p === 'logout-all' && req.method === 'POST') { for (const [t, k] of sessions) if (k === me.u.username.toLowerCase()) sessions.delete(t); return send(res, 200, {}); }
    if (p === 'history' && req.method === 'POST') {            // only Operators and Admins may save readings
      if (!isOp(me.u)) return send(res, 403, { error: 'View only: ask an Operator for access.' });
      const { plant, rows } = await readBody(req);
      if (!Number.isInteger(plant) || plant < 0 || plant >= PLANTS || !Array.isArray(rows) || rows.length > 50) return send(res, 400, { error: 'Bad history data.' });
      const now = Date.now();
      rows.forEach(r => { if (okNum(r.sol, 500) && okNum(r.win, 500) && okNum(r.load, 500) && okNum(r.soc, 100)) history.push({ ts: now, plant, sol: +r.sol.toFixed(2), win: +r.win.toFixed(2), load: +r.load.toFixed(2), soc: +r.soc.toFixed(1), by: me.u.username }); });
      if (history.length > MAX_ROWS) history = history.slice(-MAX_ROWS);
      store('history.json', history); return send(res, 200, { saved: rows.length });
    }
    if (p.startsWith('history') && req.method === 'GET') {
      const q = new URL(req.url, 'http://x').searchParams, plant = +q.get('plant'), from = Date.parse(q.get('from')) || 0, to = (Date.parse(q.get('to')) || Date.now()) + 864e5;
      return send(res, 200, { rows: history.filter(r => r.plant === plant && r.ts >= from && r.ts < to).slice(-1500) });
    }
    if (p === 'share' && req.method === 'POST') {              // read-only report link (no login needed to open it)
      if (!isOp(me.u)) return send(res, 403, { error: 'View only: ask an Operator for access.' });
      const { report } = await readBody(req);
      if (!report || typeof report !== 'object') return send(res, 400, { error: 'No report.' });
      const id = crypto.randomBytes(9).toString('hex');
      shares[id] = { at: Date.now(), by: me.u.username, report: { title: String(report.title).slice(0, 100), lines: (report.lines || []).slice(0, 30).map(x => String(x).slice(0, 200)), series: (report.series || []).slice(0, 300).map(Number).filter(Number.isFinite) } };
      store('shares.json', shares); return send(res, 200, { id });
    }
    if (p === 'device-key' && req.method === 'POST') {         // Admin makes the key an ESP32 uses
      if (me.u.role !== 'Admin') return send(res, 403, { error: 'Administrators only.' });
      dev = { key: crypto.randomBytes(16).toString('hex'), at: Date.now() }; store('device.json', dev); return send(res, 200, { key: dev.key });
    }
    if (p === 'devices' && req.method === 'GET') return send(res, 200, { live, hasKey: !!dev.key });
    if (me.u.role !== 'Admin') return send(res, 403, { error: 'Administrators only.' });
    if (p === 'users' && req.method === 'GET') return send(res, 200, { users: Object.values(users).map(({ username, role, requested }) => ({ username, role, requested: !!requested })) });
    if (p === 'users/role' && req.method === 'POST') {
      const { username, role } = await readBody(req), t = users[String(username).toLowerCase()];
      if (!t || !['Admin', 'Operator', 'Viewer'].includes(role)) return send(res, 400, { error: 'Unknown user or role.' });
      if (t.role === 'Admin' && role !== 'Admin' && Object.values(users).filter(x => x.role === 'Admin').length < 2) return send(res, 400, { error: 'There must be at least one Administrator.' });
      t.role = role; delete t.requested; save(); return send(res, 200, {});
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) { send(res, 400, { error: e.message }); }
}

http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (p.startsWith('/api/')) return api(req, res, p.slice(5));
  const f = p === '/' ? 'index.html' : p.slice(1), full = path.join(ROOT, f);
  if (!(f === 'index.html' || f.startsWith('assets/')) || !full.startsWith(path.join(ROOT, path.sep))) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': f.startsWith('assets/') ? 'public, max-age=86400' : 'no-cache' });
    res.end(data);
  });
}).listen(PORT, () => console.log(`Prakhar running at http://localhost:${PORT}`));