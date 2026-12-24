import { openStore, synced, VISITS } from './store.js';
import { sums, tripDays, isoLocal, daysBetween, splitBudget, afford, forecast, addDays } from './money.js';
import { PLACES, DOTS, VIEW } from './places.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rs = (n) => (Math.round(n) < 0 ? '−' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
const fmt = (d, o) => new Date(d + 'T12:00:00').toLocaleDateString('en-IN', o);
const nice = (d) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
const short = (d) => fmt(d, { day: 'numeric', month: 'short' });
const time12 = (t) => { if (!t) return ''; const [h, m] = t.split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`; };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const mapLink = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p)}`;

const ICONS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  money: '<path d="M7 5h10M7 9.5h10M7 5h3.5a4.5 4.5 0 0 1 0 9H7l7 6"/>',
  plan: '<path d="M12 21s7-6 7-11.5a7 7 0 0 0-14 0C5 15 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  bookings: '<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v2.5M14 11v2M14 15.5V18"/>',
  lists: '<path d="m4 7 1.5 1.5L8 5.5M4 16l1.5 1.5L8 14.500M12 7h8M12 16h8"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  Travel: '<path d="M4 16v-4l2-6h12l2 6v4zM4 12h16M6 16v2.500M18 16v2.500"/>',
  Stay: '<path d="M4 19V6M4 16h16v3M20 16v-3a3 3 0 0 0-3-3h-6v6"/><circle cx="7.5" cy="12" r="1.500"/>',
  Food: '<path d="M4 11h16a8 8 0 0 1-5 7.500H9A8 8 0 0 1 4 11zM9 4v3M13 4v3"/>',
  Activities: '<path d="m3 19 6-11 4 6 2.500-3.500L21 19z"/>',
  Shopping: '<path d="M5 8h14l1 12H4zM9 8a3 3 0 0 1 6 0"/>',
  Other: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3.5"/>',
};
const icon = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] || ICONS.Other}</svg>`;
// Types you add get the nearest icon.
const LIKE = [['Food', /food|dinner|lunch|breakfast|snack|cafe|chai|coffee|drink|restaurant|meal/i], ['Shopping', /shop|gift|cloth|souvenir|shawl/i],
  ['Travel', /travel|cab|taxi|fuel|petrol|flight|train|bus|transport|car|parking/i], ['Stay', /stay|hotel|houseboat|room|hostel/i], ['Activities', /activit|ski|gondola|ticket|sight|tour|pony|shikara|adventure/i]];
const badge = (c) => `<span class="badge">${icon(ICONS[c] ? c : LIKE.find(([, r]) => r.test(c))?.[0])}</span>`;

// trips is null until the list has loaded. trip and items are the open trip's, set in render().
const state = { user: undefined, trips: null, itemsBy: {}, tripId: null, trip: null, items: [], limited: false, pick: null, tab: 'today', day: null, waiting: false, error: '' };
let store;
const openId = () => decodeURIComponent(location.hash.match(/^#\/trip\/(.+)$/)?.[1] || '');
const put = (id, v, t = state.tripId) => store.put(t, id, v);

const TABS = { today: 'Today', money: 'Money', plan: 'Plan', bookings: 'Bookings', lists: 'Lists' };
const ADD = { today: ['expense', 'Add expense'], money: ['expense', 'Add expense'], plan: ['plan', 'Add plan'], bookings: ['booking', 'Add booking'], lists: ['task', 'Add item'] };
const BASICS = [
  ['pack', 'Photo IDs'], ['pack', 'Chargers and power bank'], ['pack', 'Regular medicines and a basic kit'], ['pack', 'Toiletries'],
  ['pack', 'Clothes for each day'], ['pack', 'Comfortable shoes'], ['todo', 'Check the weather before packing'],
  ['todo', 'Download offline maps'], ['todo', 'Do web check-in'], ['todo', 'Lock up at home: gas, water, switches'],
];
const STARTER = [
  ['pack', 'Thermal innerwear, 2–3 sets each'], ['pack', 'Heavy down jackets'], ['pack', 'Waterproof gloves'],
  ['pack', 'Woollen caps and mufflers'], ['pack', 'Thick woollen socks'], ['pack', 'Waterproof shoes with good grip'],
  ['pack', 'Sunglasses for snow glare'], ['pack', 'Sunscreen, lip balm, moisturiser'], ['pack', 'Regular medicines and a basic kit'],
  ['pack', 'Power bank (cold drains phones fast)'], ['pack', 'Photo IDs for both of us'],
  ['todo', 'Check our SIMs will work in J&K (ask about prepaid)'],
  ['todo', 'Download offline maps'], ['todo', 'Ask each hotel about heating and hot water'],
  ['todo', 'Keep some cash for places without signal'], ['todo', 'Check road and flight status before leaving'],
];

const of = (type) => state.items.filter((i) => i.type === type);
const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99');

function strip(s, pick) {
  const days = tripDays(state.trip), today = isoLocal();
  const top = Math.max(s.share, ...days.map((d) => s.byDay[d] || 0), 1);
  return `<ol class="strip">${days.map((d) => {
    const v = s.byDay[d] || 0;
    const inner = `<span class="col"><i style="height:${(v / top) * 100}%"></i></span><b>${+d.slice(8)}</b><small>${fmt(d, { weekday: 'narrow' })}</small>`;
    return `<li><button class="${d === today ? 'now' : ''} ${pick === d ? 'on' : ''}" data-day="${d}" aria-label="${nice(d)}, ${rs(v)} spent" ${pick === d ? 'aria-current="date"' : ''}>${inner}</button></li>`;
  }).join('')}</ol>`;
}

const mapBtn = (p) => (p ? `<a class="map" href="${esc(mapLink(p))}" target="_blank" rel="noopener" aria-label="Open ${esc(p)} in Maps">${icon('plan')}</a>` : '');
const planRow = (p) => `<li class="row"><button class="body" data-edit="${esc(p.id)}"><span class="when">${time12(p.time) || 'Any time'}</span><span class="what">${esc(p.title)}${p.note ? `<small>${esc(p.note)}</small>` : ''}</span></button>${mapBtn(p.place)}</li>`;
function bookRow(b) {
  const rest = b.amount - b.paid;
  return `<li class="row"><button class="body" data-edit="${esc(b.id)}">${badge(b.cat)}<span class="what">${esc(b.title)}<small>${b.until ? `${short(b.date)} to ${short(b.until)}` : nice(b.date)}${b.time ? `, ${time12(b.time)}` : ''}</small>${b.ref ? `<small>Ref ${esc(b.ref)}</small>` : ''}</span><span class="amt">${rs(b.amount)}<small class="${rest > 0 ? 'late' : ''}">${rest > 0 ? `${rs(rest)} due` : 'Paid'}</small></span></button>${mapBtn(b.place)}</li>`;
}

function recap(s) {
  const top = of('expense').sort((a, b) => b.amount - a.amount).slice(0, 3);
  const cats = Object.entries(s.byCat).map(([c, v]) => [c, v.spent + v.due]).filter(([, t]) => t).sort((a, b) => b[1] - a[1]);
  if (!cats.length) return '';
  const all = s.spent + s.due;
  return `<section><h3>Where it went</h3><ul class="cats">${cats.map(([c, t]) => `<li>${badge(c)}<span>${esc(c)}</span><span class="muted">${rs(t)}, ${Math.round(t / all * 100)}%</span><div class="bar"><i style="width:${t / all * 100}%"></i></div></li>`).join('')}</ul>
    <p class="muted under">${rs(all / s.total)} a day over ${s.total} days</p></section>
    ${top.length ? `<section><h3>Biggest expenses</h3><ul class="rows">${top.map((e) => `<li class="row"><button class="body" data-edit="${esc(e.id)}">${badge(e.cat)}<span class="what">${esc(e.note || e.cat)}<small>${nice(e.date)}</small></span><span class="amt">${rs(e.amount)}</span></button></li>`).join('')}</ul></section>` : ''}`;
}

const range = (t) => `${short(t.start)} to ${fmt(t.end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
function home() {
  const today = isoLocal();
  const all = Object.entries(state.trips).map(([id, t]) => ({ id, t, s: sums(t, state.itemsBy[id] || [], today) }));
  const next = all.filter((x) => x.s.phase !== 'after').sort((a, b) => a.t.start.localeCompare(b.t.start));
  const past = all.filter((x) => x.s.phase === 'after').sort((a, b) => b.t.start.localeCompare(a.t.start));
  const when = ({ t, s }) => {
    const n = daysBetween(today, t.start);
    return s.phase === 'during' ? `Day ${s.total - s.daysLeft + 1} of ${s.total}` : s.phase === 'before' ? (n === 1 ? 'Tomorrow' : `In ${n} days`) : `${s.total} day${s.total === 1 ? '' : 's'}`;
  };
  const card = (x, big) => {
    const used = x.s.spent + x.s.due;
    return `<li><button class="trip ${big ? 'next' : ''}" data-trip="${esc(x.id)}"><span class="tag">${when(x)}</span><b>${esc(x.t.name)}</b><small>${range(x.t)}</small><span class="bar"><i class="${used > x.t.budget ? 'over' : ''}" style="width:${x.t.budget ? Math.min(used / x.t.budget * 100, 100) : 0}%"></i></span><small>${rs(used)} ${x.s.phase === 'after' ? 'spent' : 'spent or booked'} of ${rs(x.t.budget)}</small></button></li>`;
  };
  const days = past.reduce((n, x) => n + x.s.total, 0), money = past.reduce((n, x) => n + x.s.spent + x.s.due, 0);
  return `${state.limited ? '<p class="alert">To add more trips, publish the updated Firestore rules, then reopen the app.</p>' : ''}
    ${next.length ? `<section><h2>Coming up</h2><ul class="trips">${next.map((x, i) => card(x, i === 0)).join('')}</ul></section>` : ''}
    ${!all.length ? '<section><h2>No trips yet</h2><p class="empty">Add one to start its budget, plan and lists.</p></section>' : ''}
    ${state.limited ? '' : '<button class="main wide" data-newtrip>New trip</button>'}
    ${past.length ? `<section class="past"><h2>Past trips</h2><p class="muted">${past.length} trip${past.length === 1 ? '' : 's'}, ${days} days, ${rs(money)} spent</p><ul class="trips">${past.map((x) => card(x)).join('')}</ul></section>` : ''}
    ${mapCard()}`;
}

// done: visited on a finished trip or marked by hand. soon: on a trip that hasn't ended.
function visited() {
  const today = isoLocal(), done = new Map(), soon = new Map();
  const add = (m, code, trip) => { if (PLACES[code]) m.set(code, [...(m.get(code) || []), ...(trip ? [trip] : [])]); };
  for (const v of state.itemsBy[VISITS] || []) add(done, v.id);
  for (const t of Object.values(state.trips)) for (const c of t.states || []) add(t.end < today ? done : soon, c, t);
  return { done, soon };
}
function indiaMap({ done, soon }, tappable) {
  const cls = (c) => `${done.has(c) ? 'done' : soon.has(c) ? 'soon' : ''} ${tappable && state.pick === c ? 'pick' : ''}`;
  const at = (c) => (tappable ? `data-place="${c}"` : '');
  // Outlined places go last so their neighbours don't cover the outline.
  const order = Object.keys(PLACES).sort((a, b) => (soon.has(a) + 2 * (state.pick === a)) - (soon.has(b) + 2 * (state.pick === b)));
  return `<svg class="india" viewBox="${VIEW}" role="img" aria-label="Map of India, ${done.size} of 36 states and union territories visited">${order.map((c) => `<path class="${cls(c)}" ${at(c)} d="${PLACES[c][1]}"/>`).join('')}${Object.entries(DOTS).map(([c, [x, y]]) => `<circle class="${cls(c)}" ${at(c)} cx="${x}" cy="${y}" r="13"/>`).join('')}</svg>`;
}
const legend = '<p class="legend"><span><i class="done"></i>Visited</span><span><i class="soon"></i>Coming up</span></p>';
function mapCard() {
  const v = visited();
  return `<section><h2>Where we’ve been</h2><button class="mapcard" data-map aria-label="Open the travel map">${indiaMap(v)}<span><strong>${v.done.size}</strong> of 36 states and UTs visited${v.soon.size ? `<small>${[...v.soon.keys()].filter((c) => !v.done.has(c)).map((c) => esc(PLACES[c][0])).slice(0, 3).join(', ') || 'More'} coming up</small>` : ''}</span></button></section>`;
}
function mapPage() {
  const v = visited(), own = new Set((state.itemsBy[VISITS] || []).map((i) => i.id)), c = state.pick;
  const why = (code) => {
    const past = (v.done.get(code) || []).map((t) => `${t.name}, ${fmt(t.start, { month: 'short', year: 'numeric' })}`);
    const next = (v.soon.get(code) || []).map((t) => `${t.name}, from ${short(t.start)}`);
    return [...past, ...next].map(esc).join('. ');
  };
  const toggle = (code) => !(v.done.get(code) || []).length;
  return `${state.limited ? '<p class="alert">To mark past visits, publish the updated Firestore rules, then reopen the app.</p>' : ''}
    <section>${indiaMap(v, true)}${legend}
      <div class="picked" aria-live="polite">${c ? `<div><b>${esc(PLACES[c][0])}</b><small>${why(c) || (own.has(c) ? 'Marked as visited' : 'Not visited yet')}</small></div>${toggle(c) && !state.limited ? `<button class="second" data-visit="${c}">${own.has(c) ? 'Unmark' : 'We’ve been here'}</button>` : ''}` : '<p class="muted">Tap a state you’ve been to.</p>'}</div></section>
    <section><div class="head"><h2>All places</h2><span class="muted">${v.done.size} of 36</span></div><ul class="rows">${Object.keys(PLACES).map((code) => `<li class="row task"><label><input type="checkbox" data-been="${code}" aria-label="Visited ${esc(PLACES[code][0])}" ${v.done.has(code) ? 'checked' : ''} ${toggle(code) && !state.limited ? '' : 'disabled'}></label><span class="body"><span class="what">${esc(PLACES[code][0])}${why(code) ? `<small>${why(code)}</small>` : ''}</span></span></li>`).join('')}</ul>
    <p class="muted under">Places from finished trips fill in by themselves. Map simplified from <a href="https://github.com/datameet/maps" target="_blank" rel="noopener">DataMeet</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.</p></section>`;
}
function setVisit(code, on) {
  if (on) store.put(VISITS, code, { type: 'visit', at: Date.now(), by: state.user.name });
  else store.remove(VISITS, code);
}

const views = {
  today(s) {
    const today = isoLocal(), { trip } = state;
    const away = daysBetween(today, trip.start);
    const lead = {
      before: ['To spend per day on the trip', s.share, `${away} day${away === 1 ? '' : 's'} to go`],
      during: [s.safe < 0 ? 'Over today’s share by' : 'Safe to spend today', Math.abs(s.safe), `Day ${s.total - s.daysLeft + 1} of ${s.total}`],
      after: [s.left < 0 ? 'Over budget by' : 'Left in the pot', Math.abs(s.left), 'Trip finished'],
    }[s.phase];
    const f = forecast(trip, s);
    const focus = s.phase === 'before' ? trip.start : today;
    const plans = of('plan').filter((p) => p.date === focus).sort(byTime);
    const active = of('booking').filter((b) => b.date <= focus && (b.until || b.date) >= focus);
    const dues = of('booking').filter((b) => b.amount > b.paid).sort((a, b) => (a.dueOn || '9').localeCompare(b.dueOn || '9'));
    return `
    <section class="lead">
      <p>${lead[2]}</p><h2>${lead[0]}</h2><strong>${rs(lead[1])}</strong>
      <p>${s.phase === 'during' ? `${rs(s.todaySpent)} spent today. ` : ''}${s.phase === 'after' ? `${rs(s.spent + s.due)} spent of ${rs(trip.budget)}` : `${rs(s.free)} left to spend${s.bufferLeft ? `, plus ${rs(s.bufferLeft)} buffer` : ''}`}</p>
      ${s.after ? `<p>${s.after === 1 ? 'Last day' : `Next ${s.after} days`}: <b>${rs(s.later)}${s.after === 1 ? '' : ' a day'}</b></p>` : ''}
      ${strip(s)}
    </section>
    ${s.phase === 'after' ? '' : '<section><button class="second wide-btn" data-afford>Can we afford it?</button></section>'}
    ${f ? `<section><h3>At this pace</h3><p>${f.left < 0 ? `You’ll finish <b class="late">${rs(-f.left)} over budget</b>${s.buffer ? ', with the buffer used up' : ''}.` : f.left < s.bufferLeft ? `You’ll need <b class="late">${rs(s.bufferLeft - f.left)} from the buffer</b>.` : `You’ll finish <b>${rs(f.left - s.bufferLeft)} under budget</b>${s.bufferLeft ? `, with ${rs(s.bufferLeft)} of buffer untouched` : ''}.`}</p><p class="muted">Based on ${rs(f.pace)} a day over ${f.done} full day${f.done === 1 ? '' : 's'}. Bookings are counted separately.</p></section>` : ''}
    ${s.phase === 'after' ? '' : `<section><h3>${s.phase === 'before' ? 'First day, ' : ''}${nice(focus)}</h3>
      ${plans.length ? `<ul class="rows">${plans.map(planRow).join('')}</ul>` : '<p class="empty">Nothing planned for this day yet.</p>'}</section>`}
    ${active.length && s.phase !== 'after' ? `<section><h3>Bookings for this day</h3><ul class="rows">${active.map(bookRow).join('')}</ul></section>` : ''}
    ${s.phase === 'after' ? recap(s) : ''}
    ${dues.length ? `<section><h3>Still to pay</h3><ul class="rows">${dues.map((b) => `<li class="row"><button class="body" data-edit="${esc(b.id)}">${badge(b.cat)}<span class="what">${esc(b.title)}<small class="${b.dueOn && b.dueOn < today ? 'late' : ''}">${b.dueOn ? `Due ${nice(b.dueOn)}` : 'No due date'}</small></span><span class="amt">${rs(b.amount - b.paid)}</span></button></li>`).join('')}</ul></section>` : ''}`;
  },
  money(s) {
    const { trip } = state;
    const groups = {};
    for (const e of of('expense')) (groups[e.date] ||= []).push(e);
    const pct = (n) => (trip.budget ? (n / trip.budget) * 100 : 0);
    const used = Math.min(pct(s.spent), 100), held = Math.min(pct(s.due), 100 - used);
    return `
    <section><div class="head"><h2>${rs(s.spent)} spent</h2><button class="link" data-budgets>Edit budgets</button></div>
      <div class="bar big"><i style="width:${used}%"></i><i class="due" style="width:${held}%"></i></div>
      <p class="muted">${s.due ? `${rs(s.due)} due on bookings, ` : ''}${s.free < 0 ? `${rs(-s.free)} over budget` : `${rs(s.free)} left to spend`} of ${rs(trip.budget)}</p>
      <div class="buffer"><span><b>Buffer</b><small>${!s.buffer ? 'Set some money aside for overspending' : s.bufferUsed ? `${rs(s.bufferUsed)} used to cover overspending` : 'Not touched yet'}</small></span>${s.buffer ? `<span class="amt">${rs(s.bufferLeft)}<small>left of ${rs(s.buffer)}</small></span>` : '<button class="link" data-budgets>Add</button>'}</div></section>
    <section><h3>Budget by type</h3><ul class="cats">${Object.entries(s.byCat).map(([c, v]) => {
      const cap = trip.cats[c] || 0, t = v.spent + v.due, rest = cap - t, pc = (n) => (cap ? Math.min(n / cap * 100, 100) : n ? 100 : 0);
      const cover = s.left < 0 ? '' : s.bufferUsed ? 'from the buffer' : 'from unassigned money';
      const used = cap ? `${Math.round(t / cap * 100)}% used, ` : 'No budget, ';
      const note = rest < 0 ? `<span class="late">${used}${rs(-rest)} over</span><span>${cover}</span>` : `<span>${used}${rs(rest)} left</span><span>${rest && s.daysLeft ? `${rs(rest / s.daysLeft)} a day` : ''}</span>`;
      return `<li>${badge(c)}<span>${esc(c)}</span><span class="muted">${rs(t)} of ${rs(cap)}</span><div class="bar"><i class="${rest < 0 ? 'over' : ''}" style="width:${pc(v.spent)}%"></i><i class="due" style="width:${Math.min(pc(v.due), 100 - pc(v.spent))}%"></i></div><small>${note}</small></li>`;
    }).join('')}</ul>${s.spare > 0 ? `<p class="muted under">${rs(s.spare)} isn’t assigned to any type.</p>` : s.spare < 0 ? `<p class="late under">These add up to ${rs(-s.spare)} more than the total budget.</p>` : ''}</section>
    <section><h3>Expenses</h3>${Object.keys(groups).length ? Object.keys(groups).sort().reverse().map((d) => `<h4>${nice(d)}<span>${rs(s.byDay[d])}</span></h4><ul class="rows">${groups[d].sort((a, b) => b.at - a.at).map((e) => `<li class="row"><button class="body" data-edit="${esc(e.id)}">${badge(e.cat)}<span class="what">${esc(e.note || e.cat)}<small>${esc(e.cat)}${e.by ? `, added by ${esc(e.by)}` : ''}</small></span><span class="amt">${rs(e.amount)}</span></button></li>`).join('')}</ul>`).join('') : '<p class="empty">No expenses yet. Add the first one and the budget updates.</p>'}
      <p class="muted">Bookings already count towards the totals, so don’t add them here too.</p></section>`;
  },
  plan(s) {
    const days = tripDays(state.trip), today = isoLocal();
    const d = days.includes(state.day) ? state.day : days.includes(today) ? today : days[0];
    state.day = d;
    const list = of('plan').filter((p) => p.date === d).sort(byTime);
    const lost = of('plan').filter((p) => !days.includes(p.date));
    return `<section>${strip(s, d)}<h2>Day ${days.indexOf(d) + 1}, ${nice(d)}</h2>
      ${list.length ? `<ul class="rows">${list.map(planRow).join('')}</ul>` : '<p class="empty">Nothing planned yet. Add a place, a drive or a meal.</p>'}</section>
      ${lost.length ? `<section><h3>Outside the trip dates</h3><ul class="rows">${lost.map(planRow).join('')}</ul></section>` : ''}`;
  },
  bookings() {
    const list = of('booking').sort((a, b) => a.date.localeCompare(b.date));
    return `<section><h2>Bookings</h2>${list.length ? `<ul class="rows">${list.map(bookRow).join('')}</ul>` : '<p class="empty">Add flights, hotels and cabs here. Confirmation numbers stay available without signal.</p>'}</section>`;
  },
  lists() {
    const all = of('task').sort((a, b) => a.done - b.done || a.at - b.at);
    const block = (k, name) => {
      const l = all.filter((t) => t.list === k);
      return l.length ? `<section><div class="head"><h2>${name}</h2><span class="muted">${l.filter((t) => t.done).length} of ${l.length} done</span></div><ul class="rows">${l.map((t) => `<li class="row task ${t.done ? 'done' : ''}"><label><input type="checkbox" data-tick="${esc(t.id)}" aria-label="Done: ${esc(t.title)}" ${t.done ? 'checked' : ''}></label><button class="body" data-edit="${esc(t.id)}"><span class="what">${esc(t.title)}${t.who ? `<small>${esc(t.who)}</small>` : ''}</span></button></li>`).join('')}</ul></section>` : '';
    };
    const hasStarter = all.some((t) => t.id.startsWith('start-'));
    return (block('pack', 'Packing') + block('todo', 'To do') || '<section><h2>Lists</h2><p class="empty">Nothing here yet.</p></section>')
      + (hasStarter ? '' : `<section><button class="second" data-starter>${state.tripId === 'kashmir' ? 'Add a winter Kashmir starter list' : 'Add a basic starter list'}</button></section>`);
  },
};

function render() {
  const id = openId();
  if (id !== state.tripId) { state.tripId = id; state.tab = 'today'; state.day = null; }
  state.trip = state.trips?.[id] || null;
  state.items = state.itemsBy[id] || [];
  const { user, trip } = state;
  const onMap = Boolean(user) && location.hash === '#/map';
  const status = !synced ? 'This phone only' : !user ? '' : !navigator.onLine ? 'Offline' : state.error ? 'Not synced' : state.waiting ? 'Syncing' : 'Synced';
  $('#top').innerHTML = `${user && trip ? `<button class="back" data-home aria-label="All trips">${icon('back')}</button><button class="title" data-budget aria-label="Edit ${esc(trip.name)}, ${range(trip)}"><h1>${esc(trip.name)}</h1><span>${range(trip)}${icon('edit')}</span></button>` : onMap ? `<button class="back" data-home aria-label="All trips">${icon('back')}</button><div><h1>Travel map</h1></div>` : '<div><h1>Our trips</h1></div>'}${status ? `<button class="status" data-account>${status}</button>` : ''}`;
  $('#dock').hidden = !user || !trip;
  if (!user) {
    $('#view').innerHTML = user === undefined
      ? `<p class="empty">${state.error ? esc(state.error) : 'Opening your trip…'}</p>`
      : `<section class="gate"><h2>Your trips, on both phones</h2><p>Sign in with one of the two Google accounts set up for this app.</p>${state.error ? `<p class="late">${esc(state.error)}</p>` : ''}<button class="main" data-signin>Sign in with Google</button></section>`;
    return;
  }
  const alert = state.error ? `<p class="alert">${esc(state.error)}</p>` : '';
  if (!trip) {
    $('#view').innerHTML = alert + (state.trips ? (onMap ? mapPage() : home()) : state.error ? '' : '<p class="empty">Loading your trips…</p>');
    return;
  }
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-go="${k}" ${k === state.tab ? 'aria-current="page"' : ''}>${icon(k)}<span>${v}</span></button>`).join('');
  $('#add').innerHTML = icon('add');
  $('#add').setAttribute('aria-label', ADD[state.tab][1]);
  $('#view').innerHTML = alert + views[state.tab](sums(trip, state.items, isoLocal()));
}

const field = (label, name, type, value, extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const chips = (legend, name, opts, v) => `<fieldset><legend>${legend}</legend><div class="chips">${opts.map(([k, n]) => `<label><input type="radio" name="${name}" value="${esc(k)}" ${k === v ? 'checked' : ''} required><span>${esc(n)}</span></label>`).join('')}</div></fieldset>`;
// An entry can hold a type that was since removed: keep showing it.
const catPick = (own, usual) => {
  const all = Object.keys(state.trip.cats);
  if (own && !all.includes(own)) all.push(own);
  return chips('Type', 'cat', all.map((c) => [c, c]), own || (all.includes(usual) ? usual : all[0]));
};
const money = 'inputmode="decimal" min="0" step="any"';

const forms = {
  expense: (i) => field('Amount (₹)', 'amount', 'number', i.amount, `${money} required`) + catPick(i.cat, 'Food') + field('What for', 'note', 'text', i.note, 'maxlength="120"') + field('Date', 'date', 'date', i.date || isoLocal(), 'required') + `<div class="chips quick"><button type="button" data-date="${isoLocal()}">Today</button><button type="button" data-date="${isoLocal(new Date(Date.now() - 864e5))}">Yesterday</button></div>`,
  plan: (i) => field('What', 'title', 'text', i.title, 'required maxlength="120"') + `<div class="two">${field('Date', 'date', 'date', i.date || state.day, 'required')}${field('Time', 'time', 'time', i.time)}</div>` + field('Place, for the map link', 'place', 'text', i.place) + field('Notes', 'note', 'text', i.note),
  booking: (i) => field('What', 'title', 'text', i.title, 'required maxlength="120" placeholder="Flight, houseboat, cab"') + catPick(i.cat, 'Stay') + `<div class="two">${field('Total cost (₹)', 'amount', 'number', i.amount, `${money} required`)}${field('Paid so far (₹)', 'paid', 'number', i.paid ?? 0, money)}</div><div class="two">${field('From', 'date', 'date', i.date || state.trip.start, 'required')}${field('To', 'until', 'date', i.until)}</div><details ${i.time || i.dueOn || i.ref || i.place ? 'open' : ''}><summary>More details</summary><div class="two">${field('Time', 'time', 'time', i.time)}${field('Balance due on', 'dueOn', 'date', i.dueOn)}</div>` + field('Confirmation number', 'ref', 'text', i.ref) + field('Place, for the map link', 'place', 'text', i.place) + '</details>',
  task: (i) => field('Item', 'title', 'text', i.title, 'required maxlength="160"') + chips('List', 'list', [['pack', 'Packing'], ['todo', 'To do']], i.list || 'pack') + field('Who', 'who', 'text', i.who, 'placeholder="Optional"'),
};
const NAMES = { expense: 'expense', plan: 'plan', booking: 'booking', task: 'item' };

function openSheet(title, body, onSave, onDelete, kind = '') {
  const d = $('#sheet');
  d.innerHTML = `<form method="dialog" class="${kind}"><h2 tabindex="-1" ${kind === 'adding' ? '' : 'autofocus'}>${title}</h2>${body}<div class="acts"><p class="late" id="formerr" role="alert"></p>${onDelete ? '<button type="button" class="del" data-del>Delete</button>' : ''}<button type="button" class="second" data-close>${onSave ? 'Cancel' : 'Close'}</button>${onSave ? '<button class="main">Save</button>' : ''}</div></form>`;
  const f = $('form', d);
  f.onsubmit = (e) => {
    e.preventDefault();
    const problem = onSave?.(Object.fromEntries(new FormData(f)));
    if (problem) $('#formerr').textContent = problem; else d.close();
  };
  f.addEventListener('input', () => { $('#formerr').textContent = ''; });
  $('[data-close]', d).onclick = () => d.close();
  if (onDelete) $('[data-del]', d).onclick = () => { d.close(); onDelete(); };
  d.querySelectorAll('[data-date]').forEach((b) => { b.onclick = () => { f.elements.date.value = b.dataset.date; }; });
  d.onclick = (e) => { if (e.target === d) d.close(); };
  d.showModal();
}

function canAfford() {
  const tid = state.tripId;
  openSheet('Can we afford it?', field('Price (₹)', 'amount', 'number', '', `${money} required`) + catPick('', 'Shopping') + '<div id="answer" aria-live="polite"></div>', (v) => {
    const amount = Number(v.amount) || 0;
    if (amount <= 0) return 'Enter a price above zero.';
    if (tid === state.tripId) setTimeout(() => edit('expense', null, { amount, cat: v.cat }));
  }, null, 'adding');
  const f = $('#sheet form');
  $('.acts .main', f).textContent = 'Add as expense';
  f.oninput = () => {
    const x = Number(f.elements.amount.value) || 0, cat = f.elements.cat.value;
    if (x <= 0) { $('#answer').innerHTML = ''; return; }
    const s = sums(state.trip, state.items, isoLocal()), a = afford(state.trip, state.items, isoLocal(), x, cat);
    const [head, text] = {
      yes: ['Yes', `It fits in today’s share, with ${rs(a.today)} left for today.`],
      buffer: ['Only from the buffer', `It would use ${rs(a.buffer)} of the buffer, leaving ${rs(a.bufferLeft)}.`],
      stretch: ['Yes, but it’s a stretch', a.days ? `${s.phase === 'during' ? 'The other' : 'Your'} ${a.days} day${a.days === 1 ? '' : 's'} would get ${rs(a.to)} a day instead of ${rs(a.from)}.` : `It’s the last day, and ${rs(a.left)} would be left to spend.`],
      no: ['No', `It would take the trip ${rs(a.short)} over budget${s.buffer ? ', even with the buffer' : ''}.`],
    }[a.verdict];
    // Before the trip there is no share for today, so a small dip is a plain yes.
    const easy = a.verdict === 'stretch' && s.phase === 'before' && a.to >= a.from * 0.9;
    $('#answer').innerHTML = `<p class="verdict ${a.verdict === 'no' ? 'late' : ''}">${easy ? 'Yes' : head}</p><p>${text}</p><p class="muted">${esc(cat)}: ${a.room < 0 ? `${rs(-a.room)} over its budget` : `${rs(a.room)} left in its budget`}.</p>`;
  };
}

function edit(type, item, preset) {
  const tid = state.tripId;
  const { id, ...old } = item || preset || {};
  openSheet(`${item ? 'Edit' : 'Add'} ${NAMES[type]}`, forms[type](old), (v) => {
    for (const k in v) v[k] = v[k].trim();
    if ('amount' in v) v.amount = Number(v.amount) || 0;
    if ('paid' in v) v.paid = Number(v.paid) || 0;
    if ('title' in v && !v.title) return 'Give it a name.';
    if (type === 'expense' && v.amount <= 0) return 'Enter an amount above zero.';
    if (type === 'booking' && v.paid > v.amount) return 'Paid so far is more than the total cost.';
    if (v.until && v.until < v.date) return 'The “To” date is before the “From” date.';
    if (type === 'task') v.done = old.done || false;
    if (type === 'plan') state.day = v.date;
    put(id || newId(), { ...old, ...v, type, at: old.at ?? Date.now(), by: old.by || state.user.name }, tid);
    toast('Saved');
  }, item && (() => {
    store.remove(tid, id);
    toast('Deleted', () => put(id, old, tid));
  }), item ? '' : 'adding');
}

const statePick = (on) => `<details><summary>States, for the travel map<span id="statecount"></span></summary><div class="chips">${Object.entries(PLACES).map(([c, [n]]) => `<label><input type="checkbox" name="st" value="${c}" ${on.includes(c) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div></details>`;
const pickedStates = () => [...document.querySelectorAll('#sheet [name=st]:checked')].map((i) => i.value);
const showCount = () => { const n = pickedStates().length; $('#statecount').textContent = n ? ` (${n})` : ''; };
// Popular destinations whose name isn't the state's.
const KNOWN = {
  JK: 'kashmir srinagar gulmarg pahalgam jammu', LA: 'leh', HP: 'himachal manali shimla dharamshala spiti kasol', UK: 'rishikesh nainital mussoorie dehradun auli',
  RJ: 'jaipur udaipur jodhpur jaisalmer', KL: 'munnar alleppey kochi wayanad', KA: 'coorg bengaluru bangalore mysore hampi gokarna', TN: 'ooty kodaikanal chennai madurai',
  MH: 'mumbai pune lonavala mahabaleshwar', WB: 'darjeeling kolkata', SK: 'gangtok', AN: 'andaman', PY: 'pondicherry', UP: 'agra varanasi ayodhya lucknow', TG: 'hyderabad', GJ: 'kutch ahmedabad', ML: 'shillong', PB: 'amritsar',
};
function guessStates(name) {
  const n = name.toLowerCase(), words = n.split(/[^a-z]+/);
  return Object.keys(PLACES).filter((c) => ` ${words.join(' ')} `.includes(` ${PLACES[c][0].toLowerCase().split(/[^a-z]+/).join(' ')} `) || (KNOWN[c] || '').split(' ').some((w) => w && words.includes(w)));
}

function newTrip() {
  const lists = Object.entries(state.trips).filter(([id]) => (state.itemsBy[id] || []).some((i) => i.type === 'task'));
  openSheet('New trip', field('Where', 'name', 'text', '', 'required maxlength="40" placeholder="Goa, Kerala, Bali"')
    + `<div class="two">${field('Start', 'start', 'date', '', 'required')}${field('End', 'end', 'date', '', 'required')}</div>`
    + field('Total budget (₹)', 'budget', 'number', '', `${money} required`)
    + (lists.length ? `<label>Reuse lists from<select name="copy"><option value="">Start empty</option>${lists.map(([id, t]) => `<option value="${esc(id)}">${esc(t.name)}</option>`).join('')}</select></label>` : '') + statePick([]),
  (v) => {
    const name = v.name.trim(), budget = Number(v.budget) || 0;
    if (!name) return 'Give the trip a name.';
    if (v.end < v.start) return 'The end date is before the start date.';
    const t = newId();
    store.saveTrip(t, { name, start: v.start, end: v.end, budget, cats: splitBudget(budget), states: pickedStates() });
    for (const { id, ...i } of state.itemsBy[v.copy] || []) if (i.type === 'task') put(id, { ...i, done: false }, t);
    location.hash = `#/trip/${t}`;
    toast('Trip added');
  }, null, 'adding');
  // Fill in the state from the name, until someone picks for themselves.
  let own = false;
  $('#sheet form').oninput = (e) => {
    if (e.target.name === 'st') own = true;
    else if (e.target.name === 'name' && !own) {
      const g = guessStates(e.target.value);
      document.querySelectorAll('#sheet [name=st]').forEach((i) => { i.checked = g.includes(i.value); });
    }
    showCount();
  };
}
const IDEAS = ['Dinners', 'Lunches', 'Breakfasts', 'Cabs', 'Fuel', 'Gifts', 'Tips'];
const budgetRow = (name = '', amount = '') => `<div class="brow" data-old="${esc(name)}"><input aria-label="Type" class="bname" value="${esc(name)}" maxlength="30" placeholder="Type"><input aria-label="Budget for ${esc(name || 'this type')} (₹)" class="bamt" type="number" value="${amount}" ${money} placeholder="₹0"><button type="button" class="x" aria-label="Remove ${esc(name || 'this type')}">${icon('close')}</button></div>`;
function editBudgets() {
  const t = state.trip, tid = state.tripId;
  const d = $('#sheet'), rows = () => [...d.querySelectorAll('.brow')].map((r) => ({ old: r.dataset.old, name: $('.bname', r).value.trim(), amount: Math.max(Number($('.bamt', r).value) || 0, 0) }));
  openSheet('Budgets', `<div class="two">${field('Total budget (₹)', 'budget', 'number', t.budget, `${money} required`)}${field('Buffer (₹)', 'buffer', 'number', t.buffer || '', `${money} placeholder="₹0"`)}</div>
    <p class="muted">The buffer is part of the total. It stays aside until a type goes over its budget.</p>
    <h3>Budget by type</h3><div id="brows">${Object.entries(t.cats).map(([c, v]) => budgetRow(c, v)).join('')}</div>
    <div class="chips quick" id="ideas"></div><p id="spare" class="muted" aria-live="polite"></p>`,
  (v) => {
    const list = rows().filter((r) => r.name || r.amount), names = list.map((r) => r.name.toLowerCase());
    const budget = Number(v.budget) || 0, buffer = Number(v.buffer) || 0, sum = list.reduce((n, r) => n + r.amount, buffer);
    if (!list.length) return 'Keep at least one type.';
    if (names.includes('')) return 'Give every type a name.';
    const twice = list.find((r, i) => names.indexOf(r.name.toLowerCase()) !== i);
    if (twice) return `“${twice.name}” is there twice.`;
    if (sum > budget + 0.5) return `The types and buffer add up to ${rs(sum - budget)} more than the total.`;
    store.saveTrip(tid, { ...t, budget, buffer, cats: Object.fromEntries(list.map((r) => [r.name, r.amount])), order: list.map((r) => r.name) });
    const renamed = Object.fromEntries(list.filter((r) => r.old && r.old !== r.name).map((r) => [r.old, r.name]));
    for (const { id, ...i } of state.itemsBy[tid] || []) if (renamed[i.cat]) put(id, { ...i, cat: renamed[i.cat] }, tid);
    toast('Budgets saved');
  });
  const f = $('form', d);
  const refresh = () => {
    const have = rows().map((r) => r.name.toLowerCase());
    $('#ideas').innerHTML = `<button type="button" data-idea="">Add a type</button>${IDEAS.filter((n) => !have.includes(n.toLowerCase())).map((n) => `<button type="button" data-idea="${n}">+ ${n}</button>`).join('')}`;
    count();
  };
  const count = () => {
    const spare = (Number(f.elements.budget.value) || 0) - (Number(f.elements.buffer.value) || 0) - rows().reduce((n, r) => n + r.amount, 0);
    $('#spare').className = spare < -0.5 ? 'late' : 'muted';
    $('#spare').textContent = Math.abs(spare) < 0.5 ? 'Everything is assigned.' : spare > 0 ? `${rs(spare)} left to assign.` : `${rs(-spare)} too much. Lower a type, the buffer, or raise the total.`;
  };
  f.oninput = count;
  f.onclick = (e) => {
    const b = e.target.closest('button');
    if (b?.classList.contains('x')) { b.closest('.brow').remove(); refresh(); }
    else if (b && 'idea' in b.dataset) {
      $('#brows').insertAdjacentHTML('beforeend', budgetRow(b.dataset.idea));
      const r = $('#brows').lastElementChild;
      r.dataset.old = '';
      refresh();
      $(b.dataset.idea ? '.bamt' : '.bname', r).focus();
    }
  };
  refresh();
}

function removeTrip(tid) {
  openSheet(`Delete ${esc(state.trips[tid].name)}?`, `<p>This removes the trip and its ${(state.itemsBy[tid] || []).length} entries from both phones. It can’t be undone.</p>`, null, () => {
    location.hash = '';
    store.removeTrip(tid);
    toast('Trip deleted');
  });
}

function editBudget() {
  const t = state.trip, tid = state.tripId;
  const plans = () => (state.itemsBy[tid] || []).filter((i) => i.type === 'plan');
  openSheet('Edit trip', field('Name', 'name', 'text', t.name, 'required maxlength="40"')
    + `<div class="two">${field('Start', 'start', 'date', t.start, 'required')}${field('End', 'end', 'date', t.end, 'required')}</div>`
    + '<label class="move" id="move" hidden><input type="checkbox" name="move" checked><span></span></label>'
    + statePick(t.states || []),
  (v) => {
    if (v.end < v.start) return 'The end date is before the start date.';
    if (!v.name.trim()) return 'Give the trip a name.';
    store.saveTrip(tid, { ...t, name: v.name.trim(), start: v.start, end: v.end, states: pickedStates() });
    // Day plans keep their place in the trip. Bookings and expenses have real dates, so they stay.
    const by = daysBetween(t.start, v.start);
    if (by && v.move) for (const { id, ...p } of plans()) put(id, { ...p, date: addDays(p.date, by) }, tid);
    state.day = null;
    toast('Trip saved');
  }, state.limited ? null : () => removeTrip(tid));
  showCount();
  const f = $('#sheet form');
  f.oninput = () => {
    showCount();
    const by = f.elements.start.value ? daysBetween(t.start, f.elements.start.value) : 0, n = plans().length;
    $('#move').hidden = !by || !n;
    $('#move span').textContent = `Move ${n} day plan${n === 1 ? '' : 's'} ${Math.abs(by)} day${Math.abs(by) === 1 ? '' : 's'} ${by > 0 ? 'later' : 'earlier'} too`;
  };
}

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${msg}</span>${undo ? '<button>Undo</button>' : ''}`;
  if (undo) $('button', t).onclick = () => { undo(); t.hidden = true; };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 2200);
}

document.addEventListener('click', async (e) => {
  const place = e.target.closest('[data-place]');
  if (place) { state.pick = place.dataset.place; render(); return; }
  const b = e.target.closest('button');
  if (!b || b.closest('dialog, #toast')) return;
  const d = b.dataset;
  if (b.id === 'add') edit(ADD[state.tab][0]);
  else if (d.go) { state.tab = d.go; render(); scrollTo(0, 0); }
  else if (d.day) { state.day = d.day; state.tab = 'plan'; render(); }
  else if (d.edit) { const i = state.items.find((x) => x.id === d.edit); if (i) edit(i.type, i); }
  else if ('budget' in d) editBudget();
  else if ('budgets' in d) editBudgets();
  else if ('afford' in d) canAfford();
  else if (d.trip) { location.hash = `#/trip/${encodeURIComponent(d.trip)}`; }
  else if ('map' in d) location.hash = '#/map';
  else if (d.visit) setVisit(d.visit, !(state.itemsBy[VISITS] || []).some((i) => i.id === d.visit));
  else if ('home' in d) location.hash = '';
  else if ('newtrip' in d) newTrip();
  else if ('starter' in d) (state.tripId === 'kashmir' ? STARTER : BASICS).forEach(([list, title], n) => put(`start-${n}`, { type: 'task', list, title, who: '', done: false, at: n, by: '' }));
  else if ('signin' in d) {
    try { await store.signIn(); }
    catch (err) {
      if (/popup-closed|cancelled-popup/.test(err.code)) return;
      state.error = err.code === 'auth/popup-blocked' ? 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.' : `Sign-in didn’t work: ${err.message}`;
      render();
    }
  } else if ('account' in d) {
    if (!synced) openSheet('Saved on this phone only', '<p>Sync isn’t set up yet, so entries stay in this browser. When it’s switched on, they move into your shared trips.</p>');
    else {
      openSheet('Sync', `<p>Signed in as ${esc(state.user.email)}.</p><p>Changes made without signal are kept here and sent when you’re back online.</p><button type="button" class="second" id="out">Sign out</button>`);
      $('#out').onclick = () => { $('#sheet').close(); store.signOut(); };
    }
  }
});
document.addEventListener('change', (e) => {
  const been = e.target.dataset?.been;
  if (been) { state.pick = been; setVisit(been, e.target.checked); return; }
  const tick = e.target.dataset?.tick;
  const item = tick && state.items.find((x) => x.id === tick);
  if (!item) return;
  const { id, ...t } = item;
  put(id, { ...t, done: e.target.checked });
});
// On Plan, swipe sideways to change day.
let touch;
$('#view').addEventListener('touchstart', (e) => { touch = e.touches.length === 1 && !e.target.closest('.strip') ? e.touches[0] : null; }, { passive: true });
$('#view').addEventListener('touchend', (e) => {
  if (!touch || state.tab !== 'plan') return;
  const dx = e.changedTouches[0].clientX - touch.clientX, dy = e.changedTouches[0].clientY - touch.clientY;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
  const days = tripDays(state.trip), next = days[days.indexOf(state.day) - Math.sign(dx)];
  if (next) { state.day = next; render(); }
}, { passive: true });
addEventListener('hashchange', () => { $('#sheet').close(); render(); scrollTo(0, 0); });
addEventListener('online', render);
addEventListener('offline', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();
try { store = await openStore((patch) => { Object.assign(state, patch); render(); }); }
catch (err) { state.error = `Couldn’t start sync: ${err.message}`; render(); }

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
