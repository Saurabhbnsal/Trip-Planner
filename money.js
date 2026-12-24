// Pure money and date sums, kept apart from the page so they can be tested.
const DAY = 86400000;
const toUTC = (d) => { const [y, m, n] = d.split('-').map(Number); return Date.UTC(y, m - 1, n); };

export const isoLocal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);
export const addDays = (d, n) => new Date(toUTC(d) + n * DAY).toISOString().slice(0, 10);
export function tripDays({ start, end }) {
  const n = Math.min(daysBetween(start, end) + 1, 60);
  return Array.from({ length: Math.max(n, 1) }, (_, i) => new Date(toUTC(start) + i * DAY).toISOString().slice(0, 10));
}

// Each type has its own budget. Overspending in one is covered first by money not given
// to any type, then by the buffer, so the other types keep what they were promised.
function tally(trip, items) {
  const byCat = Object.fromEntries(Object.keys(trip.cats).map((c) => [c, { spent: 0, due: 0 }]));
  const byDay = {};
  const bucket = (c) => byCat[c] || (byCat[c] = { spent: 0, due: 0 });
  let spent = 0, due = 0;
  for (const i of items) {
    if (i.type === 'expense') {
      spent += i.amount; bucket(i.cat).spent += i.amount;
      byDay[i.date] = (byDay[i.date] || 0) + i.amount;
    } else if (i.type === 'booking') {
      const rest = Math.max(i.amount - i.paid, 0);
      spent += i.paid; due += rest;
      bucket(i.cat).spent += i.paid; bucket(i.cat).due += rest;
    }
  }
  const buffer = trip.buffer || 0;
  const spare = trip.budget - buffer - Object.values(trip.cats).reduce((a, b) => a + b, 0);
  const over = Object.entries(byCat).reduce((n, [c, v]) => n + Math.max(v.spent + v.due - (trip.cats[c] || 0), 0), 0);
  const bufferUsed = Math.min(Math.max(over - Math.max(spare, 0), 0), buffer);
  const left = trip.budget - spent - due;
  return { spent, due, byCat, byDay, buffer, spare, over, bufferUsed, bufferLeft: buffer - bufferUsed, left, free: left - (buffer - bufferUsed) };
}

// left: everything in the pot. free: the same without the unused buffer.
export function sums(trip, items, today) {
  const t = tally(trip, items);
  const total = tripDays(trip).length;
  const phase = today < trip.start ? 'before' : today > trip.end ? 'after' : 'during';
  const daysLeft = phase === 'before' ? total : phase === 'after' ? 0 : daysBetween(today, trip.end) + 1;
  const todaySpent = t.byDay[today] || 0;
  // During the trip, today's share is fixed at the start of the day, then used up.
  const morning = phase === 'during' && todaySpent ? tally(trip, items.filter((i) => i.type !== 'expense' || i.date !== today)).free : t.free;
  const share = daysLeft ? morning / daysLeft : 0;
  const safe = phase === 'during' ? share - todaySpent : share;
  const after = phase === 'during' ? daysLeft - 1 : 0;
  return { ...t, phase, daysLeft, total, todaySpent, share, safe, after, later: after ? (t.free - Math.max(safe, 0)) / after : 0 };
}

// What buying something for x today does to the rest of the trip.
export function afford(trip, items, today, x, cat) {
  const s = sums(trip, items, today);
  const n = sums(trip, [...items, { type: 'expense', cat, date: today, amount: x }], today);
  const room = (trip.cats[cat] || 0) - n.byCat[cat].spent - n.byCat[cat].due;
  if (n.left < 0) return { verdict: 'no', short: -n.left, room };
  const buffer = n.bufferUsed - s.bufferUsed;
  if (buffer > 0) return { verdict: 'buffer', buffer, bufferLeft: n.bufferLeft, room };
  if (s.phase === 'during' && x <= s.safe) return { verdict: 'yes', today: s.safe - x, room };
  const days = s.phase === 'during' ? s.after : s.daysLeft;
  return { verdict: 'stretch', from: s.share, to: days ? n.free / days : 0, days, left: n.free, room };
}

// Where the pot ends up if the remaining days cost the same as the finished ones.
// Null until one full day of the trip is done. Bookings and money still due are already in s.left.
export function forecast(trip, s) {
  const done = s.total - s.daysLeft;
  if (s.phase !== 'during' || done < 1) return null;
  const pace = tripDays(trip).slice(0, done).reduce((n, d) => n + (s.byDay[d] || 0), 0) / done;
  const toCome = Math.max(pace - s.todaySpent, 0) + pace * (s.daysLeft - 1);
  return { pace, done, left: s.left - toCome };
}

// A starting split, by the same shares as the first trip. "Other" takes the rounding.
export function splitBudget(total) {
  const parts = { Travel: 55, Stay: 40, Food: 20, Activities: 20, Shopping: 10 };
  const cats = Object.fromEntries(Object.entries(parts).map(([c, p]) => [c, Math.floor((total * p) / 15000) * 100]));
  cats.Other = total - Object.values(cats).reduce((a, b) => a + b, 0);
  return cats;
}
