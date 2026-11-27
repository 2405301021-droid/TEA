'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('./server');

let server, base, dataDir;

before(async () => {
  // Use a temporary folder so tests never touch real messages
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapri-'));
  fs.copyFileSync(path.join(__dirname, 'data', 'menu.json'), path.join(dataDir, 'menu.json'));
  server = createServer({ dataDir, adminToken: 'test-token' });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});

after(() => {
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const send = (body) => fetch(`${base}/api/contact`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
const good = { name: 'Asha', email: 'asha@example.com', topic: 'Event booking', message: 'Can you cater 30 people?' };

test('health check returns ok', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).status, 'ok');
});

test('menu returns categories', async () => {
  const res = await fetch(`${base}/api/menu`);
  assert.strictEqual(res.status, 200);
  assert.ok((await res.json()).categories.length > 0);
});

test('valid message is saved', async () => {
  assert.strictEqual((await send(good)).status, 201);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'messages.json'), 'utf8'));
  assert.strictEqual(saved[0].email, good.email);
});

test('invalid message is rejected', async () => {
  const res = await send({ name: 'A', email: 'bad', message: 'short' });
  assert.strictEqual(res.status, 400);
  assert.deepStrictEqual(Object.keys((await res.json()).errors).sort(), ['email', 'message', 'name']);
});

test('admin messages need the token', async () => {
  assert.strictEqual((await fetch(`${base}/api/messages`)).status, 401);
  const res = await fetch(`${base}/api/messages`, { headers: { Authorization: 'Bearer test-token' } });
  assert.strictEqual(res.status, 200);
});

test('sixth message in 10 minutes is rate limited', async () => {
  // Two messages were already sent by the tests above
  for (let i = 0; i < 3; i++) await send(good);
  assert.strictEqual((await send(good)).status, 429);
});
