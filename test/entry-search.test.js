const { test } = require('node:test');
const assert = require('node:assert/strict');
const { index, match } = require('../public/entry-search');

const date = '2026-12-27';
const entries = index({
  trips: [
    { date, drivers: 'Ayup, Arpan', collection: 3000, status: 'done', place: 'njp', payMode: 'UPI' },
    { date, drivers: 'Ayup', collection: 5000, status: 'cancelled' },
    { date, drivers: 'Ayup', collection: 1800, status: 'no charge' },
  ],
  expenses: [
    { date, remarks: 'Oil', driver: 'Ayup', amount: 4700, createdBy: 'Mehboob' },
    { date, remarks: 'Pani gari oil', amount: 1600 },
    { date: '2026-11-18', remarks: 'ayup oil', amount: 2300 },
    { date, remarks: 'opening balance', category: 'Opening balance', amount: 50000 },
  ],
  handovers: [{ date, driver: 'Ayup', method: 'Cash', note: 'Friday', amount: 3000 }],
  places: [{ code: 'NJP', name: 'New Jalpaiguri' }],
});

test('driver and remark terms combine, regardless of order, case or missing driver field', () => {
  const result = match(entries, '  OIL   aYuP ');
  assert.equal(result.matches.length, 2);
  assert.equal(result.totals.expense, 7000);
  assert.equal(match(entries, 'pani gari').totals.expense, 1600);
  assert.equal(match(entries, 'Ayup Mehboob').matches.length, 1);
  assert.equal(match(entries, 'Jalpaiguri upi').totals.trip, 3000);
  assert.equal(match(entries, 'friday cash').totals.handover, 3000);
  assert.equal(match(entries, 'missing').matches.length, 0);
});

test('all dates, inclusive periods, readable dates and Indian currency formats', () => {
  assert.equal(match(entries, 'oil').totals.expense, 8600);
  assert.equal(match(entries, 'oil', 'expense', date, date).totals.expense, 6300);
  for (const term of ['27/12/2026', '27-12-26', '27 Dec', '2026-12-27', '₹4,700']) {
    assert.equal(match(entries, term + ' ayup', 'expense').totals.expense, 4700);
  }
  assert.equal(match(entries, 'oil', 'expense', '', '2026-11-30').totals.expense, 2300);
});

test('each record counts once, separating handovers and opening balances from the net', () => {
  const all = match(entries, '');
  assert.deepEqual(all.counts, { trip: 3, expense: 4, handover: 1 });
  assert.deepEqual(all.totals, { trip: 3000, expense: 8600, handover: 3000, opening: 50000 });
  assert.equal(match(entries, 'Ayup', 'trip').totals.trip, 3000);
  assert.equal(match(entries, 'cancelled').matches[0].amount, null);
  assert.equal(match(entries, 'Ayup', 'handover').matches.length, 1);
});

test('totals cover all matches, including rows beyond the first display batch', () => {
  const rows = index({ expenses: Array.from({ length: 217 }, () => ({ date, amount: 80, remarks: 'tyre' })) });
  const result = match(rows, 'tyre');
  assert.equal(result.matches.length, 217);
  assert.equal(result.totals.expense, 17360);
});
