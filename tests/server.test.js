// Server tests. Run with: npm test   (Node 18+, no extra packages)
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const PORT = 3199, B = `http://localhost:${PORT}/api`;
let proc, dir, admin, viewer;
const call = async (p, body, token, headers = {}) => {
  const r = await fetch(B + '/' + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prakhar-'));
  proc = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_CODE: 'testcode1' }, stdio: 'ignore' });
  for (let i = 0; i < 30; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch (e) { await new Promise(r => setTimeout(r, 200)); } }
  admin = (await call('signup', { username: 'admin1', password: 'password123', adminCode: 'testcode1' })).body.token;
  viewer = (await call('signup', { username: 'viewer1', password: 'password123' })).body.token;
});
after(() => { proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

const row = { plant: 0, rows: [{ sol: 5, win: 1, load: 4, soc: 60 }] };

test('wrong admin code is rejected', async () => {
  assert.strictEqual((await call('signup', { username: 'sneaky1', password: 'password123', adminCode: 'nope' })).status, 403);
});
test('viewer cannot save history or share, admin can', async () => {
  assert.strictEqual((await call('history', row, viewer)).status, 403);
  assert.strictEqual((await call('share', { report: { title: 't' } }, viewer)).status, 403);
  assert.strictEqual((await call('history', row, admin)).status, 200);
  const g = await call('history?plant=0&from=2020-01-01', null, viewer);
  assert.strictEqual(g.body.rows.length, 1);
});
test('share link opens without login', async () => {
  const s = await call('share', { report: { title: 'Daily', lines: ['a'], series: [1, 2] } }, admin);
  const r = await call('shared/' + s.body.id);
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.report.title, 'Daily');
  assert.strictEqual((await call('shared/doesnotexist')).status, 404);
});
test('hardware endpoint needs a key and checks ranges', async () => {
  const reading = { plant: 0, solar: 12.3, wind: 3.1, load: 9.8, soc: 64 };
  assert.strictEqual((await call('ingest', reading)).status, 401);
  assert.strictEqual((await call('device-key', {}, viewer)).status, 403);
  const key = (await call('device-key', {}, admin)).body.key;
  assert.strictEqual((await call('ingest', reading, null, { 'X-Device-Key': key })).status, 200);
  assert.strictEqual((await call('ingest', { ...reading, solar: -5 }, null, { 'X-Device-Key': key })).status, 400);
});
test('password change needs the old password and signs out other devices', async () => {
  const second = (await call('login', { username: 'admin1', password: 'password123' })).body.token;
  assert.strictEqual((await call('password', { oldPassword: 'wrong', newPassword: 'newpassword1' }, admin)).status, 401);
  assert.strictEqual((await call('password', { oldPassword: 'password123', newPassword: 'newpassword1' }, admin)).status, 200);
  assert.strictEqual((await call('me', null, second)).status, 401);
  assert.strictEqual((await call('login', { username: 'admin1', password: 'newpassword1' })).status, 200);
});