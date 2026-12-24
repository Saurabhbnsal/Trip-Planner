import { openStore, synced, defaults } from './store.js';
import { sums, tripDays, isoLocal, daysBetween } from './money.js';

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
  add: '<path d="M12 5v14M5 12h14"/>',
  Travel: '<path d="M4 16v-4l2-6h12l2 6v4zM4 12h16M6 16v2.500M18 16v2.500"/>',
  Stay: '<path d="M4 19V6M4 16h16v3M20 16v-3a3 3 0 0 0-3-3h-6v6"/><circle cx="7.5" cy="12" r="1.500"/>',
  Food: '<path d="M4 11h16a8 8 0 0 1-5 7.500H9A8 8 0 0 1 4 11zM9 4v3M13 4v3"/>',
  Activities: '<path d="m3 19 6-11 4 6 2.500-3.500L21 19z"/>',
  Shopping: '<path d="M5 8h14l1 12H4zM9 8a3 3 0 0 1 6 0"/>',
  Other: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3.5"/>',
};
const icon = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] || ICONS.Other}</svg>`;
const badge = (c) => `<span class="badge">${icon(c)}</span>`;

const state = { user: undefined, trip: defaults, items: [], tab: 'today', day: null, waiting: false, error: '' };
let store;

const TABS = { today: 'Today', money: 'Money', plan: 'Plan', bookings: 'Bookings', lists: 'Lists' };
const ADD = { today: ['expense', 'Add expense'], money: ['expense', 'Add expense'], plan: ['plan', 'Add plan'], bookings: ['booking', 'Add booking'], lists: ['task', 'Add item'] };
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

const views = {
  today(s) {
    const today = isoLocal(), { trip } = state;
    const away = daysBetween(today, trip.start);
    const lead = {
      before: ['To spend per day on the trip', s.share, `${away} day${away === 1 ? '' : 's'} to go`],
      during: [s.safe < 0 ? 'Over today’s share by' : 'Safe to spend today', Math.abs(s.safe), `Day ${s.total - s.daysLeft + 1} of ${s.total}`],
      after: [s.left < 0 ? 'Over budget by' : 'Left in the pot', Math.abs(s.left), 'Trip finished'],
    }[s.phase];
    const focus = s.phase === 'before' ? trip.start : today;
    const plans = of('plan').filter((p) => p.date === focus).sort(byTime);
    const active = of('booking').filter((b) => b.date <= focus && (b.until || b.date) >= focus);
    const dues = of('booking').filter((b) => b.amount > b.paid).sort((a, b) => (a.dueOn || '9').localeCompare(b.dueOn || '9'));
    return `
    <section class="lead">
      <p>${lead[2]}</p><h2>${lead[0]}</h2><strong>${rs(lead[1])}</strong>
      <p>${s.phase === 'during' ? `${rs(s.todaySpent)} spent today. ` : ''}${rs(s.left)} left of ${rs(trip.budget)}${s.due ? `, after ${rs(s.due)} still due` : ''}</p>
      ${strip(s)}
    </section>
    ${s.phase === 'after' ? '' : `<section><h3>${s.phase === 'before' ? 'First day, ' : ''}${nice(focus)}</h3>
      ${plans.length ? `<ul class="rows">${plans.map(planRow).join('')}</ul>` : '<p class="empty">Nothing planned for this day yet.</p>'}</section>`}
    ${active.length && s.phase !== 'after' ? `<section><h3>Bookings for this day</h3><ul class="rows">${active.map(bookRow).join('')}</ul></section>` : ''}
    ${dues.length ? `<section><h3>Still to pay</h3><ul class="rows">${dues.map((b) => `<li class="row"><button class="body" data-edit="${esc(b.id)}">${badge(b.cat)}<span class="what">${esc(b.title)}<small class="${b.dueOn && b.dueOn < today ? 'late' : ''}">${b.dueOn ? `Due ${nice(b.dueOn)}` : 'No due date'}</small></span><span class="amt">${rs(b.amount - b.paid)}</span></button></li>`).join('')}</ul></section>` : ''}`;
  },
  money(s) {
    const { trip } = state;
    const groups = {};
    for (const e of of('expense')) (groups[e.date] ||= []).push(e);
    const pct = (n) => (trip.budget ? (n / trip.budget) * 100 : 0);
    const used = Math.min(pct(s.spent), 100), held = Math.min(pct(s.due), 100 - used);
    return `
    <section><div class="head"><h2>${rs(s.spent)} spent</h2><button class="link" data-budget>Edit budget</button></div>
      <div class="bar big"><i style="width:${used}%"></i><i class="due" style="width:${held}%"></i></div>
      <p class="muted">${s.due ? `${rs(s.due)} due on bookings, ` : ''}${s.left < 0 ? `${rs(-s.left)} over budget` : `${rs(s.left)} free`} of ${rs(trip.budget)}</p></section>
    <section><h3>By category</h3><ul class="cats">${Object.entries(s.byCat).map(([c, v]) => {
      const cap = trip.cats[c] || 0, t = v.spent + v.due, over = t > cap;
      return `<li>${badge(c)}<span>${esc(c)}</span><span class="${over ? 'late' : 'muted'}">${rs(t)} of ${rs(cap)}</span><div class="bar"><i class="${over ? 'over' : ''}" style="width:${cap ? Math.min(t / cap * 100, 100) : t ? 100 : 0}%"></i></div></li>`;
    }).join('')}</ul></section>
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
      + (hasStarter ? '' : '<section><button class="second" data-starter>Add a winter Kashmir starter list</button></section>');
  },
};

function render() {
  const { user, trip } = state;
  const status = !synced ? 'This phone only' : !user ? '' : !navigator.onLine ? 'Offline' : state.error ? 'Not synced' : state.waiting ? 'Syncing' : 'Synced';
  $('#top').innerHTML = `<div><h1>Kashmir</h1><p>${fmt(trip.start, { day: 'numeric', month: 'short' })} to ${fmt(trip.end, { day: 'numeric', month: 'short', year: 'numeric' })}</p></div>${status ? `<button class="status" data-account>${status}</button>` : ''}`;
  $('#dock').hidden = !user;
  if (!user) {
    $('#view').innerHTML = user === undefined
      ? `<p class="empty">${state.error ? esc(state.error) : 'Opening your trip…'}</p>`
      : `<section class="gate"><h2>Your trip, on both phones</h2><p>Sign in with the Google account that’s on this trip.</p>${state.error ? `<p class="late">${esc(state.error)}</p>` : ''}<button class="main" data-signin>Sign in with Google</button></section>`;
    return;
  }
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-go="${k}" ${k === state.tab ? 'aria-current="page"' : ''}>${icon(k)}<span>${v}</span></button>`).join('');
  $('#add').innerHTML = icon('add');
  $('#add').setAttribute('aria-label', ADD[state.tab][1]);
  $('#view').innerHTML = (state.error ? `<p class="alert">${esc(state.error)}</p>` : '') + views[state.tab](sums(trip, state.items, isoLocal()));
}

const field = (label, name, type, value, extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const chips = (legend, name, opts, v) => `<fieldset><legend>${legend}</legend><div class="chips">${opts.map(([k, n]) => `<label><input type="radio" name="${name}" value="${esc(k)}" ${k === v ? 'checked' : ''} required><span>${esc(n)}</span></label>`).join('')}</div></fieldset>`;
const catPick = (v) => chips('Category', 'cat', Object.keys(state.trip.cats).map((c) => [c, c]), v);
const money = 'inputmode="decimal" min="0" step="any"';

const forms = {
  expense: (i) => field('Amount (₹)', 'amount', 'number', i.amount, `${money} required`) + catPick(i.cat || 'Food') + field('What for', 'note', 'text', i.note, 'maxlength="120"') + field('Date', 'date', 'date', i.date || isoLocal(), 'required') + `<div class="chips quick"><button type="button" data-date="${isoLocal()}">Today</button><button type="button" data-date="${isoLocal(new Date(Date.now() - 864e5))}">Yesterday</button></div>`,
  plan: (i) => field('What', 'title', 'text', i.title, 'required maxlength="120"') + `<div class="two">${field('Date', 'date', 'date', i.date || state.day, 'required')}${field('Time', 'time', 'time', i.time)}</div>` + field('Place, for the map link', 'place', 'text', i.place) + field('Notes', 'note', 'text', i.note),
  booking: (i) => field('What', 'title', 'text', i.title, 'required maxlength="120" placeholder="Flight, houseboat, cab"') + catPick(i.cat || 'Stay') + `<div class="two">${field('Total cost (₹)', 'amount', 'number', i.amount, `${money} required`)}${field('Paid so far (₹)', 'paid', 'number', i.paid ?? 0, money)}</div><div class="two">${field('From', 'date', 'date', i.date || state.trip.start, 'required')}${field('To', 'until', 'date', i.until)}</div><details ${i.time || i.dueOn || i.ref || i.place ? 'open' : ''}><summary>More details</summary><div class="two">${field('Time', 'time', 'time', i.time)}${field('Balance due on', 'dueOn', 'date', i.dueOn)}</div>` + field('Confirmation number', 'ref', 'text', i.ref) + field('Place, for the map link', 'place', 'text', i.place) + '</details>',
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
  $('[data-close]', d).onclick = () => d.close();
  if (onDelete) $('[data-del]', d).onclick = () => { d.close(); onDelete(); };
  d.querySelectorAll('[data-date]').forEach((b) => { b.onclick = () => { f.elements.date.value = b.dataset.date; }; });
  d.onclick = (e) => { if (e.target === d) d.close(); };
  d.showModal();
}

function edit(type, item) {
  const { id, ...old } = item || {};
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
    store.put(id || newId(), { ...old, ...v, type, at: old.at ?? Date.now(), by: old.by || state.user.name });
    toast('Saved');
  }, item && (() => {
    store.remove(id);
    toast('Deleted', () => store.put(id, old));
  }), item ? '' : 'adding');
}

function editBudget() {
  const t = state.trip;
  openSheet('Budget and dates', field('Total budget (₹)', 'budget', 'number', t.budget, `${money} required`)
    + `<div class="two">${field('Start', 'start', 'date', t.start, 'required')}${field('End', 'end', 'date', t.end, 'required')}</div>`
    + `<h3>Split by category</h3><div class="two">${Object.entries(t.cats).map(([c, v]) => field(esc(c), 'c:' + esc(c), 'number', v, money)).join('')}</div>`,
  (v) => {
    if (v.end < v.start) return 'The end date is before the start date.';
    const cats = Object.fromEntries(Object.keys(t.cats).map((c) => [c, Number(v['c:' + c]) || 0]));
    const budget = Number(v.budget) || 0, total = Object.values(cats).reduce((a, b) => a + b, 0);
    if (Math.abs(total - budget) > 0.5) return `Categories add up to ${rs(total)}, but the budget is ${rs(budget)}.`;
    store.saveTrip({ start: v.start, end: v.end, budget, cats });
    toast('Budget saved');
  });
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
  const b = e.target.closest('button');
  if (!b || b.closest('dialog, #toast')) return;
  const d = b.dataset;
  if (b.id === 'add') edit(ADD[state.tab][0]);
  else if (d.go) { state.tab = d.go; render(); scrollTo(0, 0); }
  else if (d.day) { state.day = d.day; state.tab = 'plan'; render(); }
  else if (d.edit) { const i = state.items.find((x) => x.id === d.edit); if (i) edit(i.type, i); }
  else if ('budget' in d) editBudget();
  else if ('starter' in d) STARTER.forEach(([list, title], n) => store.put(`start-${n}`, { type: 'task', list, title, who: '', done: false, at: n, by: '' }));
  else if ('signin' in d) {
    try { await store.signIn(); }
    catch (err) {
      if (/popup-closed|cancelled-popup/.test(err.code)) return;
      state.error = err.code === 'auth/popup-blocked' ? 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.' : `Sign-in didn’t work: ${err.message}`;
      render();
    }
  } else if ('account' in d) {
    if (!synced) openSheet('Saved on this phone only', '<p>Sync isn’t set up yet, so entries stay in this browser. When it’s switched on, they move into the shared trip.</p>');
    else {
      openSheet('Sync', `<p>Signed in as ${esc(state.user.email)}.</p><p>Changes made without signal are kept here and sent when you’re back online.</p><button type="button" class="second" id="out">Sign out</button>`);
      $('#out').onclick = () => { $('#sheet').close(); store.signOut(); };
    }
  }
});
document.addEventListener('change', (e) => {
  const tick = e.target.dataset?.tick;
  const item = tick && state.items.find((x) => x.id === tick);
  if (!item) return;
  const { id, ...t } = item;
  store.put(id, { ...t, done: e.target.checked });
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
addEventListener('online', render);
addEventListener('offline', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();
try { store = await openStore((patch) => { Object.assign(state, patch); render(); }); }
catch (err) { state.error = `Couldn’t start sync: ${err.message}`; render(); }

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
