// Index only the business records already visible to the signed-in user.
const EntrySearch = (() => {
  const dateFormat = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });

  function normalize(text) {
    return text.toLowerCase().replace(/₹|,(?=\d)/g, '').replace(/(\d)-(\d)/g, '$1/$2').trim();
  }

  function index({ trips = [], expenses = [], handovers = [], places = [] }) {
    const names = new Map(places.map(p => [p.code.toLowerCase(), p.name]));
    const dates = new Map();
    const rows = [];
    function add(type, record, driver, details, amount, extra) {
      const { date, createdBy } = record;
      if (!dates.has(date)) {
        const [year, month, day] = date.split('-');
        const parsed = new Date(date + 'T00:00:00Z');
        const label = Number.isFinite(parsed.getTime()) ? dateFormat.format(parsed) : date;
        dates.set(date, { label, text: [label, date, day + '/' + month + '/' + year, day + '/' + month + '/' + year.slice(-2)] });
      }
      const { label, text } = dates.get(date);
      const description = details.filter(Boolean).join(' · ');
      const terms = normalize([type, ...text, driver, description, extra, amount, createdBy].join(' '));
      rows.push({ type, date, label, driver, description, amount, createdBy, terms,
        opening: type === 'expense' && record.category === 'Opening balance' });
    }
    for (const t of trips) {
      const placeName = names.get((t.place || '').toLowerCase());
      add('trip', t, t.drivers,
        [t.place, placeName, t.remarks, t.payMode, t.status !== 'done' && t.status],
        t.status === 'done' ? t.collection || 0 : null, t.collectedBy);
    }
    for (const e of expenses) {
      const category = e.category?.toLowerCase() === e.remarks?.trim().toLowerCase() ? '' : e.category;
      add('expense', e, e.driver, [e.remarks, category, e.paidBy === 'driver' ? 'Driver paid' : 'Office paid'], e.amount);
    }
    for (const h of handovers) {
      add('handover', h, h.driver, [h.note, h.method, h.receivedBy && 'Received by ' + h.receivedBy], h.amount, 'handed in');
    }
    return rows;
  }

  function match(rows, query, type = 'all', from = '', to = '') {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const totals = { trip: 0, expense: 0, handover: 0, opening: 0 };
    const counts = { trip: 0, expense: 0, handover: 0 };
    const matches = rows.filter(row => {
      if ((type !== 'all' && type !== row.type) || (from && row.date < from) || (to && row.date > to)) return false;
      if (!words.every(word => row.terms.includes(word))) return false;
      counts[row.type]++;
      totals[row.opening ? 'opening' : row.type] += row.amount || 0;
      return true;
    });
    return { matches, totals, counts };
  }

  return { index, match };
})();
if (typeof module !== 'undefined') module.exports = EntrySearch;
