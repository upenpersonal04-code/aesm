// Prakhar server: serves the app, and provides sign up / sign in with hashed passwords.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000, ROOT = __dirname;
const DATA = path.join(ROOT, 'data'), UF = path.join(DATA, 'users.json');
const MIME = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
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
console.log('Admin invite code (needed for Admin sign up): ' + ADMIN_CODE);
const sessions = new Map(), tries = new Map();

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
    const me = who(req);
    if (p === 'logout' && req.method === 'POST') { if (me) sessions.delete(me.t); return send(res, 200, {}); }
    if (!me) return send(res, 401, { error: 'Please sign in.' });
    if (p === 'me') return send(res, 200, { user: me.u.username, role: me.u.role });
    if (p === 'request-operator' && req.method === 'POST') { if (me.u.role === 'Viewer') { me.u.requested = true; save(); } return send(res, 200, {}); }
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