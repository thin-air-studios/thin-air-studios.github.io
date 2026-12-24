// Live world stats for /stats/. Reads the game's own public counters in the browser and draws them, so the page is current
// every time it loads. The API sends CORS and no identifier (server/src/worldstats.js): GET /v1/stats is the live totals,
// GET /v1/stats/history the permanent day-by-day series. Nothing here stores or sends anything about the visitor.
const API_BASE = 'https://api.playshortfinal.com';
const REFRESH_MS = 60000; // the live totals are cached ~3 min at the edge; a gentle refresh keeps the hero current

const nf = new Intl.NumberFormat('en-US');
const df = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dfy = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const fmt = (n) => (Number.isFinite(n) ? nf.format(Math.round(n)) : '—');
const dayMs = (iso) => Date.parse(`${iso}T00:00:00Z`);
const svgNS = 'http://www.w3.org/2000/svg';

function setStat(name, value) {
  document.querySelectorAll(`[data-stat="${name}"]`).forEach((el) => { el.textContent = value; });
}

async function getJSON(path) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(`${API_BASE}${path}`, { signal: ctl.signal, credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

function el(tag, attrs, parent) {
  const n = document.createElementNS(svgNS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

// A tooltip shared by one chart container (which is position:relative).
function tipFor(container) {
  let tip = container.querySelector('.stats-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'stats-tip';
    tip.hidden = true;
    container.appendChild(tip);
  }
  return tip;
}

function niceTop(max) {
  if (max <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(max)));
  const n = max / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function yTicks(top, count) {
  const out = [];
  for (let i = 0; i <= count; i++) out.push((top / count) * i);
  return out;
}

function yLabel(v) {
  if (v >= 1000) {
    const k = v / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return String(Math.round(v));
}

// A time-series line chart with an area fill, grid, axes, dots and an emphasised last point.
function drawLine(container, points, { color }) {
  container.textContent = '';
  if (!points.length) { container.textContent = 'No data yet.'; return; }
  const W = Math.max(260, container.clientWidth || 600);
  const H = container.classList.contains('stats-chart--hero') ? 300 : 210;
  const m = { t: 16, r: 16, b: 28, l: 48 };
  const x0 = points[0].t, x1 = points[points.length - 1].t;
  const spanX = x1 - x0 || 1;
  const top = niceTop(Math.max(...points.map((p) => p.v)));
  const X = (t) => m.l + ((t - x0) / spanX) * (W - m.l - m.r);
  const Y = (v) => H - m.b - (v / top) * (H - m.t - m.b);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMinYMid meet', class: 'stats-svg' }, container);
  const grid = el('g', { class: 'grid' }, svg);
  for (const v of yTicks(top, 4)) {
    el('line', { x1: m.l, y1: Y(v), x2: W - m.r, y2: Y(v) }, grid);
    el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end', class: 'tick' }, grid).textContent = yLabel(v);
  }
  const ax = el('g', { class: 'axis' }, svg);
  const nTicks = Math.max(2, Math.floor(W / 110));
  for (let i = 0; i <= nTicks; i++) {
    const t = x0 + (spanX * i) / nTicks;
    el('text', { x: X(t), y: H - 8, 'text-anchor': 'middle', class: 'tick' }, ax).textContent = df.format(new Date(t));
  }
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(' ');
  el('path', { d: `${line} L${X(x1).toFixed(1)} ${Y(0)} L${X(x0).toFixed(1)} ${Y(0)} Z`, class: 'mark-area', style: `fill:${color}` }, svg);
  el('path', { d: line, class: 'mark-line', style: `stroke:${color}` }, svg);
  for (const p of points) el('circle', { cx: X(p.t), cy: Y(p.v), r: p === points[points.length - 1] ? 4 : 2.3, class: 'mark-dot', style: `fill:${color}` }, svg);
  const last = points[points.length - 1];
  el('text', { x: X(last.t), y: Y(last.v) - 10, 'text-anchor': 'end', class: 'last' }, svg).textContent = fmt(last.v);
  // hover
  const tip = tipFor(container);
  const hline = el('line', { y1: m.t, y2: H - m.b, class: 'hover', opacity: 0 }, svg);
  const over = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
  over.addEventListener('pointermove', (ev) => {
    const r = over.getBoundingClientRect();
    const tx = x0 + ((ev.clientX - r.left) / r.width) * spanX;
    let p = points[0];
    for (const q of points) if (Math.abs(q.t - tx) < Math.abs(p.t - tx)) p = q;
    hline.setAttribute('x1', X(p.t)); hline.setAttribute('x2', X(p.t)); hline.setAttribute('opacity', 1);
    tip.hidden = false;
    tip.innerHTML = `<b>${fmt(p.v)}</b> landed<span>${dfy.format(new Date(p.t))}</span>`;
    tip.style.left = `${(X(p.t) / W) * container.clientWidth}px`;
    tip.style.top = `${(Y(p.v) / H) * H}px`;
  });
  over.addEventListener('pointerleave', () => { tip.hidden = true; hline.setAttribute('opacity', 0); });
}

// A bar chart for one value per day.
function drawBars(container, points, { color, unit }) {
  container.textContent = '';
  if (!points.length) { container.textContent = 'No data yet.'; return; }
  const W = Math.max(240, container.clientWidth || 400);
  const H = 210;
  const m = { t: 14, r: 10, b: 28, l: 40 };
  const top = niceTop(Math.max(1, ...points.map((p) => p.v)));
  const bw = (W - m.l - m.r) / points.length;
  const Y = (v) => H - m.b - (v / top) * (H - m.t - m.b);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMinYMid meet', class: 'stats-svg' }, container);
  const grid = el('g', { class: 'grid' }, svg);
  for (const v of yTicks(top, 3)) {
    el('line', { x1: m.l, y1: Y(v), x2: W - m.r, y2: Y(v) }, grid);
    el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end', class: 'tick' }, grid).textContent = yLabel(v);
  }
  const ax = el('g', { class: 'axis' }, svg);
  const every = Math.ceil(points.length / Math.max(3, Math.floor(W / 64)));
  points.forEach((p, i) => {
    if (i % every === 0) el('text', { x: m.l + bw * (i + 0.5), y: H - 8, 'text-anchor': 'middle', class: 'tick' }, ax).textContent = df.format(new Date(p.t));
  });
  const tip = tipFor(container);
  points.forEach((p, i) => {
    const bx = m.l + bw * i + bw * 0.14;
    const bh = Math.max(0, (H - m.b) - Y(p.v));
    const rect = el('rect', { x: bx, y: Y(p.v), width: bw * 0.72, height: bh, rx: 3, class: 'mark-bar', style: `fill:${color}` }, svg);
    rect.addEventListener('pointerenter', () => {
      tip.hidden = false;
      tip.innerHTML = `<b>${fmt(p.v)}</b> ${unit}<span>${dfy.format(new Date(p.t))}</span>`;
      tip.style.left = `${((bx + bw * 0.36) / W) * container.clientWidth}px`;
      tip.style.top = `${(Y(p.v) / H) * H}px`;
    });
    rect.addEventListener('pointerleave', () => { tip.hidden = true; });
  });
}

let last = null;

function render() {
  if (!last) return;
  const { stats, history } = last;
  const total = stats.total || {};
  const today = stats.today || {};
  const records = stats.records || {};
  setStat('landed', fmt(total.landed));
  setStat('players', fmt(total.players));
  setStat('games', fmt(total.games));
  setStat('perGame', total.games ? (total.landed / total.games).toFixed(1) : '—');
  setStat('best', fmt(records.landed));
  setStat('bestWhere', records.icao ? `at ${records.icao}` : '');
  setStat('todayLanded', fmt(today.landed));
  setStat('todayGames', fmt(today.games));

  const rows = (history.rows || []).filter((r) => r && r.date);
  const cum = rows.map((r) => ({ t: dayMs(r.date), v: Number(r.landed) }));
  // Extend the cumulative line to the live current total (the server history runs to yesterday), so it reads as live
  // end to end and meets the headline number.
  if (cum.length && Number.isFinite(Number(total.landed))) {
    const todayT = dayMs(new Date().toISOString().slice(0, 10));
    if (todayT > cum[cum.length - 1].t && Number(total.landed) >= cum[cum.length - 1].v) {
      cum.push({ t: todayT, v: Number(total.landed) });
    }
  }
  const perDay = rows.filter((r) => Number(r.landed_day) > 0).map((r) => ({ t: dayMs(r.date), v: Number(r.landed_day) }));
  const active = rows.filter((r) => Number.isFinite(Number(r.active_day))).map((r) => ({ t: dayMs(r.date), v: Number(r.active_day) }));
  const players = rows.filter((r) => Number(r.players) > 0).map((r) => ({ t: dayMs(r.date), v: Number(r.players) }));

  const cumEl = document.getElementById('stats-cum');
  const perEl = document.getElementById('stats-perday');
  const actEl = document.getElementById('stats-active');
  const plEl = document.getElementById('stats-players');
  if (cumEl) drawLine(cumEl, cum, { color: 'var(--orange)' });
  if (perEl) drawBars(perEl, perDay.slice(-21), { color: 'var(--orange)', unit: 'landed' });
  if (actEl) drawBars(actEl, active.slice(-21), { color: 'var(--teal)', unit: 'players' });
  if (plEl) drawLine(plEl, players, { color: 'var(--gold-dark)' });

  const upd = document.querySelector('[data-updated]');
  if (upd && stats.at) {
    upd.hidden = false;
    upd.textContent = `Last read ${new Date(stats.at).toLocaleString()}.`;
  }
}

async function load() {
  const page = document.querySelector('.stats-page');
  try {
    const [stats, history] = await Promise.all([getJSON('/v1/stats'), getJSON('/v1/stats/history')]);
    last = { stats, history };
    if (page) page.classList.remove('is-error');
    render();
  } catch {
    if (page && !last) page.classList.add('is-error');
  }
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(render, 150);
});

load();
setInterval(load, REFRESH_MS);
