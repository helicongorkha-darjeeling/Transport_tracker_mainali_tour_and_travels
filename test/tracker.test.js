const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { newDb, handle, SCHEMA } = require('../lib/tracker');
const XLSX = require('../public/vendor/xlsx.core.min.js');

// An in-memory store only. Never read the desktop or production database.
delete process.env.OWNER_PIN;
delete process.env.STAFF_PIN;
process.env.NO_SEED = '1';
process.env.SHEET_SYNC_KEY = crypto.randomUUID();
process.env.CASHBOOK_SYNC_KEY = crypto.randomUUID();

function fixture() {
  const db = newDb();
  const store = { run: (_, fn) => fn(db) };
  async function request(path, { method = 'GET', body, cookie = '' } = {}) {
    const req = { url: '/api/' + path, headers: { cookie }, method, body, readableEnded: true };
    const out = {};
    await handle(req, {
      writeHead(status, headers) { Object.assign(out, { status, headers }); },
      end(data) { out.body = out.headers['Content-Type'].includes('json') ? JSON.parse(data) : data; },
    }, store);
    return out;
  }
  async function login(index) {
    const { status, headers, body } = await request('login', { method: 'POST', body: { pin: db.users[index].pin } });
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body).sort(), ['id', 'name', 'role']);
    const cookie = headers['Set-Cookie'].split(';')[0];
    return (path, method, body) => request(path, { method, body, cookie });
  }
  return { db, request, login };
}

const date = '2026-11-30';
const trip = (payMode, collection, extra = {}) => ({
  date, status: 'done', drivers: 'Driver A', payMode, collection, source: 'app', ...extra,
});

test('only the owner sees default PIN warnings, which clear after rotation', async () => {
  const { db, request, login } = fixture();
  const html = fs.readFileSync('public/index.html', 'utf8') + fs.readFileSync('public/app.js', 'utf8');
  for (const { pin } of db.users) assert.equal(html.includes(pin), false);
  assert.deepEqual((await request('hint')).body, { pinLength: 4 });
  assert.equal((await request('data')).status, 401);
  const owner = await login(0);
  const staff = await login(1);
  assert.deepEqual((await staff('data')).body.users, []);
  const users = (await owner('data')).body.users;
  assert.ok(users.every(u => u.needsPinChange && !('pin' in u)));
  assert.equal((await owner('users/U2', 'PUT', { pin: '629145' })).status, 200);
  assert.equal((await staff('me')).status, 401);
  assert.deepEqual((await request('hint')).body, { pinLength: null });
  assert.deepEqual((await owner('data')).body.users.map(u => u.needsPinChange), [true, false]);
  assert.equal((await owner('my-pin', 'PUT', { current: db.users[0].pin, pin: '718260' })).status, 200);
  const refreshed = await login(0);
  assert.ok((await refreshed('data')).body.users.every(u => !u.needsPinChange));
});

test('both totals readers include old and new payment labels without changing old trips', async () => {
  const { db, request, login } = fixture();
  db.trips = [trip('T', 60), trip('online', 20), trip(' UPI ', 50), trip('Cash', 80),
    trip('T (online)', 10), trip('', 25), trip('upi', 70, { source: 'demo' }),
    trip('Cash', 99, { status: 'cancelled' }), trip('Cash', 111, { date: '2026-11-29' })];
  db.expenses = [{ date, amount: 12 }, { date, amount: 35, category: 'Opening balance' }];
  const before = JSON.stringify(db.trips);
  assert.equal((await request('daily-totals')).status, 404);
  for (const key of [process.env.SHEET_SYNC_KEY, process.env.CASHBOOK_SYNC_KEY]) {
    const report = await request('index?__path=daily-totals&from=' + date + '&key=' + key);
    assert.equal(report.status, 200);
    assert.deepEqual(report.body.days, [{ date, moneyIn: 245, cash: 80, online: 140, expenses: 12, trips: 6, expenseEntries: 1 }]);
  }
  const staff = await login(1);
  assert.deepEqual((await staff('data')).body.trips.slice(0, 6).map(t => t.payMode), ['UPI', 'UPI', 'UPI', 'Cash', 'UPI', '']);
  assert.equal(JSON.stringify(db.trips), before);
});

test('new trips, edits, CSV and Excel imports normalize payment labels', async () => {
  const { db, login } = fixture();
  const owner = await login(0);
  const staff = await login(1);
  const added = await staff('trips', 'POST', trip('upi', 30));
  assert.equal(added.status, 201);
  assert.equal(added.body.payMode, 'UPI');
  assert.equal((await staff('trips/' + added.body.id, 'PUT', { payMode: 'cash' })).body.payMode, 'Cash');
  const csv = 'date,drivers,collection,payMode\r\n' + date + ',A,20,online\r\n';
  assert.equal((await owner('import/trips', 'POST', csv)).body.added, 1);
  const script = fs.readFileSync('public/app.js', 'utf8');
  const parse = vm.runInNewContext(script.slice(script.indexOf('function parseWorkbook'), script.indexOf('// ---------- boot')) + '\nparseWorkbook', { XLSX });
  const rows = [['Driver name', 'Collection', 'Remarks'], ...['T', 'UPI', 'online', 'Cash', 'note'].map(rem => ['A', 40, rem])];
  const days = parse({ SheetNames: ['301126'], Sheets: { '301126': XLSX.utils.aoa_to_sheet(rows) } });
  assert.equal((await owner('import-days', 'POST', { days })).body.trips, 5);
  assert.deepEqual(db.trips.map(t => t.payMode), ['Cash', 'UPI', 'UPI', 'UPI', 'UPI', 'Cash', '']);
  assert.equal(db.trips.at(-1).remarks, 'note');
});

test('dated ZIP is owner-only and contains the five CSVs from the same records', async () => {
  const { db, login, request } = fixture();
  const owner = await login(0);
  const staff = await login(1);
  db.trips = [trip('T', 120, { remarks: 'Fuel, ₹50 "test"\nsecond line' })];
  db.activity = [{ summary: 'private-log-entry' }];
  assert.equal((await request('export/backup.zip')).status, 401);
  assert.equal((await staff('export/backup.zip')).status, 403);
  const result = await owner('export/backup.zip');
  assert.equal(result.status, 200);
  assert.equal(result.headers['Content-Type'], 'application/zip');
  assert.equal(result.headers['Cache-Control'], 'no-store');
  assert.match(result.headers['Content-Disposition'], /\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d_IST_tracker_.*\.zip/);
  const zip = XLSX.CFB.read(result.body, { type: 'buffer' });
  const get = name => Buffer.from(XLSX.CFB.find(zip, name).content).toString('utf8');
  const expected = Object.keys(SCHEMA).map(col => col + '.csv').concat('README.txt');
  assert.deepEqual(zip.FileIndex.filter(f => f.type === 2 && !f.name.startsWith('\x01')).map(f => f.name).sort(), expected.sort());
  for (const col of Object.keys(SCHEMA)) {
    assert.equal(get(col + '.csv'), (await owner('export/' + col + '.csv')).body);
  }
  assert.match(get('trips.csv'), /UPI/);
  assert.match(get('trips.csv'), /₹50/);
  assert.match(get('README.txt'), /trips 1/);
  assert.equal(get('README.txt').includes('private-log-entry'), false);
});
