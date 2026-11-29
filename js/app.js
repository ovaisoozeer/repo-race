import { buildRace, schedule, seeded } from './race.js';
import { buildTrack, STAGE_W } from './track.js';
import { parseRepo, fetchCommits } from './github.js';
import { demoCommits } from './demo.js';

const $ = sel => document.querySelector(sel);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const BASE_SPEED = 240;      // track px per second at 1x
const MIN_SPACING = 260;     // minimum leader travel between overtakes
const SWAP = MIN_SPACING * 0.85;
const TARGET_SECONDS = 100;  // pick a starting speed so most races finish in ~this long

const TAUNTS = ['See ya!', 'Eat my diff!', 'Merge THIS!', 'Too slow!', 'Rebased past you!',
  'Fast-forward!', 'Out of my way!', 'Pushed to main!', 'Nothing personal~', 'LGTM, bye!',
  'Shipped it!', 'Feel the commit!'];
const WAILS = ['NANI?!', 'No way!', 'Impossible…', 'My lead!!', 'Not like this!', 'Argh!',
  'Merge conflict!', "I'll be back!", 'You cheated!', 'Wait for me!', 'Hmph!', 'Unbelievable!'];
const SFX = ['ZOOOM!', 'VRRRM!', 'WHOOSH!', 'ドドド', 'ゴゴゴ', 'シュッ!', 'BWAAA!', 'ギュン!'];
const POLE_LINES = ['Still on pole~', 'Unbothered.', 'Too easy.'];

const INK = ['#e63946', '#1d4ed8', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899', '#0ea5e9', '#84cc16',
  '#f97316', '#14b8a6', '#a855f7', '#ef4444'];

let track;
let state = null; // current race
let raf = 0;

// ---------- boot ----------
function init() {
  track = buildTrack();
  drawTrack();
  fitStage();
  new ResizeObserver(fitStage).observe($('#stage-wrap'));

  $('#repo-form').addEventListener('submit', e => { e.preventDefault(); startFromInput(); });
  $('#demo-btn').addEventListener('click', () => startDemo());
  $('#play-btn').addEventListener('click', togglePlay);
  $('#skip-btn').addEventListener('click', skipToFlag);
  $('#replay-btn').addEventListener('click', () => state && restart());
  document.querySelectorAll('.speeds .chip').forEach(b =>
    b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));
  document.addEventListener('keydown', e => {
    if (!state || e.target.matches('input, select, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  });

  const q = new URLSearchParams(location.search).get('repo');
  if (q === 'demo') startDemo();
  else if (q) { $('#repo-input').value = q; startFromInput(); }
}

function fitStage() {
  const w = $('#stage-wrap').clientWidth;
  $('#stage').style.setProperty('--k', w / STAGE_W);
}

function drawTrack() {
  const svg = $('#track-svg');
  const cornerMarks = track.corners.map(c => `
    <g class="corner-mark" data-n="${c.n}" transform="translate(${c.x},${c.y})">
      <circle r="11"></circle><text dy="4">${c.n}</text>
    </g>`).join('');
  const labels = track.corners.map(c => {
    const dx = c.x < 500 ? -18 : 18, dy = c.y < 310 ? -18 : 26;
    return `<text class="corner-name" x="${c.x + dx}" y="${c.y + dy}" text-anchor="${dx < 0 ? 'end' : 'start'}">${c.name}</text>`;
  }).join('');
  svg.innerHTML = `
    <defs>
      <pattern id="tone" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <circle cx="3.5" cy="3.5" r="1.3" class="tone-dot"></circle>
      </pattern>
      <pattern id="chequer" width="8" height="8" patternUnits="userSpaceOnUse">
        <rect width="4" height="4" fill="#111"/><rect x="4" y="4" width="4" height="4" fill="#111"/>
      </pattern>
    </defs>
    <rect class="infield" width="1000" height="620" fill="url(#tone)"></rect>
    <text class="infield-title" x="560" y="330" text-anchor="middle">SILVERSTONE</text>
    <text class="infield-jp" x="560" y="368" text-anchor="middle">シルバーストン・サーキット</text>
    <path class="tarmac-ink" d="${track.d}"></path>
    <path class="tarmac" d="${track.d}"></path>
    <path class="racing-line" d="${track.d}"></path>
    <rect x="${track.start.x - 4}" y="${track.start.y - 16}" width="8" height="32" fill="url(#chequer)" stroke="#111" stroke-width="1.5"></rect>
    <text class="start-label" x="${track.start.x}" y="${track.start.y + 40}" text-anchor="middle">START / FINISH</text>
    ${cornerMarks}${labels}`;
}

// ---------- loading ----------
function setStatus(msg, isError) {
  const s = $('#status');
  s.textContent = msg;
  s.classList.toggle('error', !!isError);
}

async function startFromInput() {
  const parsed = parseRepo($('#repo-input').value);
  if (!parsed) { setStatus('That doesn\'t look like a GitHub repo. Try "owner/repo" or a github.com URL.', true); return; }
  const btn = $('.btn-go');
  btn.disabled = true;
  setStatus(`Scouting ${parsed.owner}/${parsed.repo}…`);
  try {
    const data = await fetchCommits(parsed, {
      token: $('#opt-token').value.trim() || undefined,
      maxPages: Number($('#opt-pages').value),
      onProgress: (p, n) => setStatus(`Downloading commit history… page ${p} of ${n}`),
    });
    let commits = data.commits;
    if ($('#opt-bots').checked) commits = commits.filter(c => !c.author.bot);
    if (!commits.length) throw new Error('No human commits found to race with.');
    setStatus(data.truncated
      ? `History is long, so this race covers the latest ${data.commits.length.toLocaleString()} commits on ${data.branch}.`
      : `${data.commits.length.toLocaleString()} commits on ${data.branch}. Lights out soon!`);
    const url = new URL(location.href);
    url.searchParams.set('repo', data.fullName);
    history.replaceState(null, '', url);
    launch(data.fullName, commits);
  } catch (err) {
    setStatus(err.message || String(err), true);
  } finally {
    btn.disabled = false;
  }
}

function startDemo() {
  setStatus('Demo race: a made-up team of rivals.');
  const url = new URL(location.href);
  url.searchParams.set('repo', 'demo');
  history.replaceState(null, '', url);
  launch('demo/manga-gp', demoCommits());
}

// ---------- race setup ----------
function launch(name, commits) {
  cancelAnimationFrame(raf);
  const race = buildRace(commits);
  const n = race.grid.length;
  const gap = Math.max(5, Math.min(34, (track.length * 0.55) / Math.max(1, n)));
  const plan = schedule(race, track, gap, MIN_SPACING);
  const rand = seeded(name);

  const drivers = race.grid.map((id, i) => {
    const d = race.drivers.get(id);
    return { ...d, color: INK[i % INK.length], wins: 0, gained: 0, lost: 0 };
  });
  const byId = new Map(drivers.map(d => [d.id, d]));
  plan.events.forEach(e => { byId.get(e.overtaker).gained++; byId.get(e.overtaken).lost++; });

  // Orders after each event (index -1 = grid), as rank lookup maps.
  const ranks = [rankMap(race.grid), ...plan.events.map(e => rankMap(e.order))];

  const total = plan.finishAt / BASE_SPEED;
  const speed = [1, 2, 4, 8, 32].find(s => total / s <= TARGET_SECONDS) || 32;

  state = {
    name, commits, race, plan, drivers, byId, ranks, gap, rand,
    D: 0, speed, playing: false, fired: -1, finished: false, lastT: 0, talking: [],
    quiet: n > 16, cars: new Map(),
  };

  $('#race').hidden = false;
  $('#race-name').textContent = name;
  $('#lap-total').textContent = plan.laps;
  $('#winner').hidden = true;
  $('#log').innerHTML = '';
  buildCars();
  buildTower();
  setSpeed(speed);
  render();
  logLine(`<b>${n}</b> cars on the grid, <b>${plan.events.length}</b> overtakes ahead over <b>${plan.laps}</b> lap${plan.laps === 1 ? '' : 's'}. ${esc(drivers[0].name)} starts on pole; ${esc(drivers[n - 1].name)}, the first-ever committer, starts last.`);
  $('#race').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  lightsOut();
}

function rankMap(order) {
  const m = new Map();
  order.forEach((id, i) => m.set(id, i));
  return m;
}

function restart() {
  launch(state.name, state.commits);
}

function avatarHtml(d, cls = 'ava') {
  const initials = esc(d.name.replace(/[^A-Za-z0-9]/g, ' ').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?');
  return d.avatar
    ? `<span class="${cls}" style="--c:${d.color}"><img src="${esc(d.avatar)}&s=96" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"><i>${initials}</i></span>`
    : `<span class="${cls}" style="--c:${d.color}"><i>${initials}</i></span>`;
}

function buildCars() {
  const host = $('#cars');
  host.innerHTML = '';
  const off = `path('${track.d}')`;
  [...state.drivers].reverse().forEach(d => {
    const car = document.createElement('div');
    car.className = 'car';
    car.style.offsetPath = off;
    car.style.setProperty('--c', d.color);
    car.innerHTML = '<span class="body"></span>';
    const tag = document.createElement('div');
    tag.className = 'tag' + (state.quiet ? ' quiet' : '');
    tag.style.offsetPath = off;
    tag.innerHTML = `${avatarHtml(d)}<span class="name">${esc(d.name)}</span><span class="bubble"></span>`;
    host.append(car, tag);
    state.cars.set(d.id, { car, tag, bubbleTimer: 0 });
  });
}

function buildTower() {
  const ol = $('#tower');
  ol.innerHTML = '';
  ol.style.height = `${state.drivers.length * 34}px`;
  state.drivers.forEach(d => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="pos"></span>${avatarHtml(d, 'ava sm')}<span class="tname">${esc(d.name)}</span><span class="delta"></span>`;
    li.style.setProperty('--c', d.color);
    ol.append(li);
    d.row = li;
  });
  updateTower(state.ranks[0]);
}

function updateTower(ranks, mover, loser) {
  state.drivers.forEach(d => {
    const r = ranks.get(d.id);
    d.row.style.transform = `translateY(${r * 34}px)`;
    d.row.querySelector('.pos').textContent = r + 1;
    d.row.classList.toggle('p1', r === 0);
    d.row.classList.remove('up', 'down');
  });
  if (mover) {
    void mover.row.offsetWidth;
    mover.row.classList.add('up');
    loser.row.classList.add('down');
  }
}

// ---------- playback ----------
function setSpeed(s) {
  state.speed = s;
  document.querySelectorAll('.speeds .chip').forEach(b => b.setAttribute('aria-checked', String(Number(b.dataset.speed) === s)));
  document.querySelectorAll('.speeds .chip').forEach(b => b.setAttribute('role', 'radio'));
}

function togglePlay() {
  if (!state) return;
  if (state.finished) { restart(); return; }
  state.playing ? pause() : play();
}
function play() {
  state.playing = true;
  state.lastT = performance.now();
  $('#play-btn').textContent = '❚❚';
  $('#play-btn').setAttribute('aria-label', 'Pause');
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(tick);
}
function pause() {
  state.playing = false;
  $('#play-btn').textContent = '►';
  $('#play-btn').setAttribute('aria-label', 'Play');
  cancelAnimationFrame(raf);
}

function lightsOut() {
  const lights = $('#lights');
  const lamps = lights.querySelectorAll('.lamp');
  lamps.forEach(l => l.classList.remove('on'));
  lights.hidden = false;
  pause();
  $('#play-btn').disabled = true;
  const token = state;
  let i = 0;
  const step = () => {
    if (state !== token) return;
    if (i < lamps.length) { lamps[i++].classList.add('on'); setTimeout(step, reduceMotion ? 120 : 450); return; }
    setTimeout(() => {
      if (state !== token) return;
      lights.hidden = true;
      $('#play-btn').disabled = false;
      sfx('GO!!', track.start.x - 60, track.start.y - 60, true);
      play();
    }, reduceMotion ? 150 : 700);
  };
  step();
}

function tick(now) {
  const dt = Math.min(0.1, (now - state.lastT) / 1000);
  state.lastT = now;
  state.D = Math.min(state.plan.finishAt, state.D + dt * BASE_SPEED * state.speed);
  fireEvents(true);
  render();
  if (state.D >= state.plan.finishAt) { finish(); return; }
  raf = requestAnimationFrame(tick);
}

function skipToFlag() {
  if (!state || state.finished) return;
  state.D = state.plan.finishAt;
  $('#lights').hidden = true;
  $('#play-btn').disabled = false;
  fireEvents(false);
  render();
  finish();
}

/** Index of the last event whose midpoint is <= D (binary search). */
function eventsPassed(D) {
  const ev = state.plan.events;
  let lo = 0, hi = ev.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ev[m].at <= D) lo = m + 1; else hi = m; }
  return lo - 1;
}

function fireEvents(live) {
  const k = eventsPassed(state.D);
  if (k <= state.fired) return;
  const ev = state.plan.events;
  if (live) {
    // Only dramatise the newest move; log any we skipped past in one frame.
    for (let i = state.fired + 1; i <= k; i++) logEvent(ev[i], i);
    dramatise(ev[k], k);
  } else {
    const start = Math.max(state.fired + 1, k - 40);
    for (let i = start; i <= k; i++) logEvent(ev[i], i);
  }
  state.fired = k;
  const e = ev[k];
  updateTower(state.ranks[k + 1], state.byId.get(e.overtaker), state.byId.get(e.overtaken));
}

const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

function render() {
  const { D, plan, gap, ranks } = state;
  const L = track.length;
  const done = eventsPassed(D - SWAP / 2); // fully completed moves
  const base = ranks[done + 1];
  const next = plan.events[done + 1];
  let active = null, t = 0;
  if (next && D >= next.at - SWAP / 2) { active = next; t = ease((D - (next.at - SWAP / 2)) / SWAP); }

  for (const d of state.drivers) {
    let r = base.get(d.id), lat = 0, boost = false;
    if (active) {
      const p = active.toPos + 1;
      if (d.id === active.overtaker) { r = p - t; lat = -Math.sin(Math.PI * t) * 13; boost = true; }
      else if (d.id === active.overtaken) { r = p - 1 + t; lat = Math.sin(Math.PI * t) * 3; }
    }
    const dist = (((D - gap * r) % L) + L) % L;
    const c = state.cars.get(d.id);
    c.car.style.offsetDistance = `${dist}px`;
    c.car.style.transform = `translateY(${lat}px)`;
    c.car.classList.toggle('boost', boost);
    c.tag.style.offsetDistance = `${dist}px`;
    c.tag.classList.toggle('lead', r < 0.5);
  }

  const lap = Math.min(plan.laps, Math.floor(D / L) + 1);
  $('#lap-now').textContent = lap;
  if (state.finished) $('#corner-now').textContent = 'Chequered flag';
  else if (active) $('#corner-now').textContent = `T${track.corners[active.cornerIndex].n} · ${active.corner}`;
}

// ---------- drama ----------
function pick(list) { return list[Math.floor(state.rand() * list.length)]; }

function dramatise(e, k) {
  const a = state.byId.get(e.overtaker), b = state.byId.get(e.overtaken);
  const taunt = pick(TAUNTS), wail = pick(WAILS), boom = pick(SFX);
  say(a, taunt, 'hot');
  say(b, wail, 'cold');
  const cn = track.corners[e.cornerIndex];
  if (!reduceMotion) sfx(boom, cn.x, cn.y - 30);
  flashCorner(cn.n);

  // Big close-up panel only when there is time to read it before the next move.
  const nextEv = state.plan.events[k + 1];
  const secsToNext = nextEv ? (nextEv.at - e.at) / (BASE_SPEED * state.speed) : 9;
  if (secsToNext > 0.6) closeup(e, a, b, taunt, wail, boom);
  if (e.toPos === 0) {
    const token = state;
    setTimeout(() => state === token && !state.finished && say(a, 'P1!! ★', 'hot'), 900 / state.speed);
  }
}

function hush(id) {
  const c = state.cars.get(id);
  clearTimeout(c.bubbleTimer);
  c.tag.querySelector('.bubble').className = 'bubble';
  c.tag.classList.remove('active', 'hot', 'cold');
  state.talking = state.talking.filter(x => x !== id);
}

function say(d, text, mood) {
  state.talking = (state.talking || []).filter(x => x !== d.id);
  // At most two moves' worth of chatter on screen at once.
  while (state.talking.length >= 4) hush(state.talking[0]);
  state.talking.push(d.id);
  const c = state.cars.get(d.id);
  const bubble = c.tag.querySelector('.bubble');
  bubble.textContent = text;
  bubble.className = `bubble show ${mood}`;
  c.tag.classList.remove('hot', 'cold');
  c.tag.classList.add('active', mood);
  clearTimeout(c.bubbleTimer);
  c.bubbleTimer = setTimeout(() => hush(d.id), Math.max(700, 2200 / Math.sqrt(state.speed)));
}

function sfx(text, x, y, big) {
  const el = document.createElement('div');
  el.className = 'sfx' + (big ? ' big' : '');
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.setProperty('--r', `${(state.rand() * 24 - 12).toFixed(1)}deg`);
  $('#sfx-layer').append(el);
  setTimeout(() => el.remove(), 1200);
}

function flashCorner(n) {
  const g = $(`#track-svg .corner-mark[data-n="${n}"]`);
  if (!g) return;
  g.classList.remove('hit');
  void g.getBoundingClientRect();
  g.classList.add('hit');
}

function closeup(e, a, b, taunt, wail, boom) {
  const el = $('#closeup');
  el.innerHTML = `
    <div class="cu-caption">LAP ${e.lap} · T${track.corners[e.cornerIndex].n} ${esc(e.corner.toUpperCase())}</div>
    <div class="cu-panels">
      <div class="cu-panel win">
        ${avatarHtml(a, 'ava xl')}
        <div class="cu-bubble">${esc(taunt)}</div>
        <div class="cu-name">${esc(a.name)} <small>→ P${e.toPos + 1}</small></div>
        <div class="cu-sparkle">✦</div>
      </div>
      <div class="cu-panel lose">
        ${avatarHtml(b, 'ava xl')}
        <div class="cu-bubble shout">${esc(wail)}</div>
        <div class="cu-name">${esc(b.name)} <small>→ P${e.toPos + 2}</small></div>
        <div class="cu-sweat"></div>
      </div>
      <div class="cu-sfx">${esc(boom)}</div>
    </div>
    <div class="cu-commit"><code>${esc((e.sha || '').slice(0, 7))}</code> ${esc(e.message || '')}</div>`;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), Math.max(900, 2600 / state.speed));
}

function logEvent(e, i) {
  const a = state.byId.get(e.overtaker), b = state.byId.get(e.overtaken);
  logLine(`<span class="lg-lap">L${e.lap} · ${esc(e.corner)}</span> <b style="--c:${a.color}">${esc(a.name)}</b> passes <b style="--c:${b.color}">${esc(b.name)}</b> for P${e.toPos + 1}${e.toPos === 0 ? ' <em>NEW LEADER!</em>' : ''} <span class="lg-commit">${esc((e.sha || '').slice(0, 7))} ${esc(trunc(e.message, 60))}</span>`);
}

function logLine(html) {
  const ol = $('#log');
  const li = document.createElement('li');
  li.innerHTML = html;
  ol.prepend(li);
  while (ol.children.length > 60) ol.lastChild.remove();
}

// ---------- finish ----------
function finish() {
  if (state.finished) return;
  state.finished = true;
  pause();
  $('#play-btn').textContent = '↻';
  $('#play-btn').setAttribute('aria-label', 'Replay');
  render();
  const order = state.race.final.map(id => state.byId.get(id));
  updateTower(state.ranks[state.ranks.length - 1]);
  const [w, p2, p3] = order;
  const mostGained = [...state.drivers].sort((x, y) => y.gained - x.gained)[0];
  const podium = (d, p) => d ? `<div class="pod p${p}">${avatarHtml(d, 'ava lg')}<span class="pod-name">${esc(d.name)}</span><span class="pod-step">P${p}</span></div>` : '';
  const el = $('#winner');
  el.innerHTML = `
    <div class="win-burst"></div>
    <div class="win-card">
      <p class="win-kicker">${esc(state.name)} · ${state.plan.laps} lap${state.plan.laps === 1 ? '' : 's'} · ${state.plan.events.length} overtakes</p>
      <h2 class="win-title">WINNER!!</h2>
      <div class="win-hero">${avatarHtml(w, 'ava hero')}<div class="cu-bubble big">${esc(pick(['Victory is MINE!', 'Main branch belongs to me!', 'Thanks for the reviews!', 'Ship it! 🏁']))}</div></div>
      <p class="win-name">${esc(w.name)}</p>
      <div class="podium">${podium(p2, 2)}${podium(w, 1)}${podium(p3, 3)}</div>
      ${mostGained && mostGained.gained ? `<p class="win-note">Driver of the day: <b>${esc(mostGained.name)}</b> with ${mostGained.gained} overtakes.</p>` : ''}
      <div class="win-actions">
        <button type="button" class="btn" data-act="replay">Replay</button>
        <button type="button" class="btn ghost" data-act="copy">Copy link</button>
        <button type="button" class="btn ghost" data-act="new">Race another repo</button>
      </div>
    </div>`;
  el.hidden = false;
  el.querySelector('[data-act=replay]').onclick = restart;
  el.querySelector('[data-act=new]').onclick = () => { el.hidden = true; $('#repo-input').focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  el.querySelector('[data-act=copy]').onclick = async ev => {
    try { await navigator.clipboard.writeText(location.href); ev.target.textContent = 'Copied!'; }
    catch { ev.target.textContent = location.href; }
  };
  logLine(`<em>CHEQUERED FLAG!</em> <b style="--c:${w.color}">${esc(w.name)}</b> wins ${esc(state.name)}.`);
}

// ---------- utils ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function trunc(s, n) { s = s || ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; }

// Debug hook: advance the race by `seconds` of 1x time without relying on animation frames.
window.repoRace = {
  get state() { return state; },
  step(seconds) {
    if (!state || state.finished) return;
    state.D = Math.min(state.plan.finishAt, state.D + seconds * BASE_SPEED * state.speed);
    fireEvents(true);
    render();
    if (state.D >= state.plan.finishAt) finish();
  },
};

init();
