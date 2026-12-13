// Tideborne — UI, input, animation and campaign flow.
// All rules live in engine.js; this file only presents and animates them.
import { MAPS, TERRAIN, CLASSES } from './data.js';
import {
  newGame, reachable, forecast, attack, useAbility, abilityTargets, inRange,
  planUnit, beginPhase, endFoePhase, threatTiles, unitAt, living, terrainAt,
  checkEnd, starsFor, key, dist,
} from './engine.js';
import { Renderer } from './render.js';
import { initAudio, toggleMute, sfx } from './audio.js';

const $ = id => document.getElementById(id);
const renderer = new Renderer($('board'));
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7);

let progress = { unlocked: 0, stars: {}, levels: {} };
try { progress = { ...progress, ...JSON.parse(localStorage.getItem('tideborne') || '{}') }; } catch { /* fresh */ }
const save = () => { try { localStorage.setItem('tideborne', JSON.stringify(progress)); } catch { /* private mode */ } };

let g = null;
const ui = {
  selected: null, hover: null, cursor: null, mode: 'idle',
  moveTiles: null, attackTiles: null, abilityTiles: null,
  threat: null, target: null, path: null, busy: false, preMove: null,
};
const fx = { particles: [], floaters: [], arcs: [], rings: [], projectiles: [] };
const sleep = ms => new Promise(r => setTimeout(r, shot ? Math.min(ms, 30) : ms));

function log(html) { $('log').innerHTML = html; $('status').textContent = $('log').textContent; }
function banner(small, big, ms = 1500) {
  $('banner-small').textContent = small;
  $('banner-big').textContent = big;
  const b = $('banner');
  b.classList.remove('hidden');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(banner._t);
  banner._t = setTimeout(() => b.classList.add('hidden'), ms);
}

// ---------- effects ----------
function centerOf(u) {
  const c = renderer.tileCenter(u.x, u.y, terrainAt(g, u.x, u.y).elev);
  return { x: u.px ?? c.x, y: u.py ?? c.y };
}
function burst(x, y, color, n = 16, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (0.3 + Math.random()) * speed;
    fx.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, t: 0, life: 0.55 + Math.random() * 0.4, r: 2 + Math.random() * 3.4, color });
  }
}
function floater(x, y, text, color = '#fff', size = 21) {
  fx.floaters.push({ x, y, text, color, size, t: 0, life: 1.25 });
}
function ring(x, y, color) { fx.rings.push({ x, y, color, t: 0, life: 0.6 }); }

async function animateEvents(events, actor) {
  for (const e of events) {
    if (e.type === 'attack') {
      const a = centerOf(e.attacker), t = centerOf(e.target);
      e.attacker.lunge = 0.01; e.attacker.lungeDir = Math.sign(t.x - a.x) || 1;
      const ranged = dist(e.attacker, e.target) > 1;
      if (ranged) {
        sfx.shoot();
        fx.projectiles.push({
          x: a.x, y: a.y - 44 * renderer.s, vx: (t.x - a.x) / 0.34, vy: (t.y - 34 * renderer.s - (a.y - 44 * renderer.s)) / 0.34,
          t: 0, life: 0.34, color: e.attacker.side === 'hero' ? '#ffe29a' : '#ff9d8a',
        });
        await sleep(340);
      } else { sfx.swing(); await sleep(230); }
    } else if (e.type === 'hit' || e.type === 'crit') {
      const t = centerOf(e.target);
      e.target.flash = 0.22;
      burst(t.x, t.y - 34 * renderer.s, e.type === 'crit' ? '#ffd166' : '#ff8a75', e.type === 'crit' ? 26 : 15);
      floater(t.x, t.y - 88 * renderer.s, (e.type === 'crit' ? 'CRIT ' : '') + '−' + e.amount,
        e.type === 'crit' ? '#ffd166' : '#ffab91', e.type === 'crit' ? 27 : 21);
      if (e.type === 'crit') { renderer.shake = 7; sfx.crit(); } else sfx.hit();
      log(`<b>${e.attacker.name}</b> ${e.counter ? 'counters' : 'hits'} <b>${e.target.name}</b> for ${e.amount}${e.type === 'crit' ? ' — critical!' : ''}.`);
      await sleep(330);
    } else if (e.type === 'miss') {
      const t = centerOf(e.target);
      floater(t.x, t.y - 88 * renderer.s, 'MISS', '#bfe9e2', 19);
      sfx.miss();
      log(`<b>${e.attacker.name}</b> misses <b>${e.target.name}</b>${e.why?.length ? ' (' + e.why.join(', ') + ')' : ''}.`);
      await sleep(300);
    } else if (e.type === 'death') {
      const t = centerOf(e.unit);
      e.unit.deathT = 1;
      burst(t.x, t.y - 30 * renderer.s, e.unit.side === 'hero' ? '#7fd8ff' : '#ff8a75', 30, 170);
      ring(t.x, t.y, e.unit.side === 'hero' ? '#7fd8ff' : '#ff8a75');
      floater(t.x, t.y - 96 * renderer.s, e.unit.side === 'hero' ? 'FALLEN' : 'SUNK!', '#fff', 23);
      sfx.death();
      log(`<b>${e.unit.name}</b> ${e.unit.side === 'hero' ? 'has fallen…' : 'sinks beneath the waves!'}`);
      await sleep(480);
    } else if (e.type === 'heal') {
      const t = centerOf(e.unit);
      burst(t.x, t.y - 26 * renderer.s, '#2ee6a8', 14, 80);
      floater(t.x, t.y - 88 * renderer.s, '+' + e.amount + ' HP', '#2ee6a8', 20);
      sfx.heal();
      log(`<b>${e.unit.name}</b> recovers ${e.amount} HP${e.shrine ? ' at the tide shrine' : ''}.`);
      await sleep(320);
    } else if (e.type === 'ability') {
      const t = centerOf(e.unit);
      floater(t.x, t.y - 104 * renderer.s, '✦ ' + e.ability.name, '#e1bee7', 24);
      ring(t.x, t.y, '#ce93d8');
      log(`<b>${e.unit.name}</b> uses <b>${e.ability.name}</b>!`);
      if (e.ability.id === 'tidalwave') { renderer.shake = 9; sfx.wave(); }
      else if (e.ability.id === 'chain' || e.ability.id === 'hexbolt') sfx.zap();
      else sfx.swing();
      await sleep(420);
    } else if (e.type === 'arc') {
      const a = centerOf(e.from), b = centerOf(e.to);
      fx.arcs.push({ x1: a.x, y1: a.y - 40 * renderer.s, x2: b.x, y2: b.y - 40 * renderer.s, t: 0, life: 0.5, color: '#c9a7ff', seed: (Math.random() * 99) | 0 });
      await sleep(180);
    } else if (e.type === 'stun' || e.type === 'stunned') {
      const t = centerOf(e.unit);
      floater(t.x, t.y - 92 * renderer.s, '💫 STUNNED', '#f48fb1', 19);
      sfx.stun(); await sleep(300);
    } else if (e.type === 'burn' || e.type === 'burnTick') {
      const t = centerOf(e.unit);
      burst(t.x, t.y - 30 * renderer.s, '#ff9800', 12, 90);
      floater(t.x, t.y - 92 * renderer.s, '🔥 BURNING', '#ffb74d', 18);
      await sleep(280);
    } else if (e.type === 'blink') {
      const t = centerOf(e.unit);
      burst(t.x, t.y - 30 * renderer.s, '#f48fb1', 22, 120);
      ring(t.x, t.y, '#f48fb1'); sfx.zap();
      await sleep(240);
    } else if (e.type === 'reinforce') {
      const t = centerOf(e.unit);
      burst(t.x, t.y - 20 * renderer.s, '#7fd8ff', 20, 110);
      floater(t.x, t.y - 92 * renderer.s, '🌊 REINFORCEMENT', '#7fd8ff', 17);
      log(`🌊 <b>${e.unit.name}</b> rides the tide into battle!`);
      await sleep(360);
    } else if (e.type === 'whirlpool') {
      const t = centerOf(e.unit);
      floater(t.x, t.y - 92 * renderer.s, '🌀 WHIRLPOOL −5', '#7fd8ff', 18);
      sfx.wave(); await sleep(300);
    } else if (e.type === 'shield') {
      const t = centerOf(e.unit);
      floater(t.x, t.y - 80 * renderer.s, '🛡 −' + e.amount + ' blocked', '#7fd8ff', 16);
    } else if (e.type === 'push') {
      await sleep(220);
    }
  }
  if (actor) actor.lunge = 0;
}

// ---------- HUD ----------
function refreshHud() {
  if (!g) return;
  $('obj-text').textContent = {
    rout: '⚔ Rout the brine host', seize: '✦ Seize the beacon shrine',
    survive: `🌊 Hold the gate — turn ${Math.min(g.turn, g.map.surviveTurns)} of ${g.map.surviveTurns}`,
    boss: '👑 Slay the Drowned King',
  }[g.map.objective];
  $('turn-count').textContent = `Map ${g.mapIndex + 1} · ${g.map.title} · Turn ${g.turn}` +
    (g.phase === 'foe' ? ' · Enemy phase' : '');
  const strip = $('turn-strip');
  strip.innerHTML = '';
  const order = [...living(g, 'hero'), ...living(g, 'foe')];
  for (const u of order) {
    const d = document.createElement('div');
    d.className = 'turn-pip' + (u.side === 'foe' ? ' enemy' : '') +
      (ui.selected === u ? ' active' : '') + (u.acted && g.phase === u.side ? ' done' : '');
    d.title = `${u.name} — ${CLASSES[u.cls].name} · ${u.hp}/${u.maxHp} HP`;
    d.innerHTML = u.icon + (u.ability && u.cd === 0 ? '<small>✦</small>' : '');
    strip.appendChild(d);
  }
  $('tonic-n').textContent = '×' + g.tonics;
  $('end-turn').disabled = ui.busy || g.phase !== 'hero' || !!g.over;
  updateUnitCard();
}

function unitCardHtml(u) {
  const t = terrainAt(g, u.x, u.y);
  const chips = [u.stun > 0 && '<span class="status-chip stun">💫 stunned</span>',
    u.burn > 0 && '<span class="status-chip burn">🔥 burning</span>',
    u.shield > 0 && `<span class="status-chip shield">🛡 shield ${u.shield}</span>`].filter(Boolean).join('');
  return `<h2>${u.icon} ${u.name}</h2><div class="sub">${CLASSES[u.cls].name} · Lv ${u.level} · ${u.side === 'hero' ? 'Tidewarden' : 'Brine host'}</div>
    <div class="hpbar"><div class="hpfill${u.hp <= u.maxHp * 0.3 ? ' low' : ''}" style="width:${u.hp / u.maxHp * 100}%"></div></div>
    <div class="hptext">${u.hp} / ${u.maxHp} HP ${chips}</div>
    <div class="statgrid">
      <span>⚔ Attack <b>${u.atk}</b></span><span>🛡 Defence <b>${u.def}</b></span>
      <span>👣 Move <b>${u.move}</b></span><span>🎯 Range <b>${u.range[0]}${u.range[1] > u.range[0] ? '–' + u.range[1] : ''}</b></span>
      <span>💥 Crit <b>${u.crit}%</b></span><span>✦ Ability <b>${u.ability ? (u.cd === 0 ? 'ready' : u.cd + ' turns') : '—'}</b></span>
    </div>
    ${u.ability ? `<div class="ability-box"><b>✦ ${u.ability.name}</b> — ${u.ability.desc}</div>` : ''}
    <div class="terrain-note">📍 ${t.name}${t.cover ? ` · cover −${t.cover} to be hit` : ''}${t.elev ? ` · height ${t.elev} (+hit, +damage)` : ''}${t.heal ? ` · heals ${t.heal}/turn` : ''}${t.hurt ? ` · ${t.hurt} damage/turn!` : ''}${t.exposed ? ' · exposed: +10 to be hit' : ''}</div>`;
}
function updateUnitCard() {
  const u = ui.selected?.alive ? ui.selected
    : (ui.hover && unitAt(g, ui.hover.x, ui.hover.y)) || null;
  const card = $('unit-card');
  if (!u) { card.classList.add('hidden'); return; }
  card.innerHTML = unitCardHtml(u);
  card.classList.remove('hidden');
}

function showForecast(attacker, target) {
  const f = forecast(g, attacker, target);
  const el = $('forecast');
  el.innerHTML = `<h3>⚔ DAMAGE FORECAST</h3>
    <div class="versus"><span>${attacker.icon} ${attacker.name}</span><span class="vs">VS</span><span>${target.name} ${target.icon}</span></div>
    <div class="frow"><span>Hit chance</span><b class="${f.hit >= 75 ? 'good' : f.hit < 55 ? 'bad' : ''}">${f.hit}%</b></div>
    <div class="frow"><span>Damage</span><b>${f.dmg}${f.lethal ? ' ☠ LETHAL' : ''}</b></div>
    <div class="frow"><span>Critical</span><b>${f.crit}% ×1.6</b></div>
    <div class="frow"><span>Enemy counter</span><b class="${f.counter ? 'bad' : 'good'}">${f.counter ? f.counter.hit + '% · ' + f.counter.dmg + ' dmg' : 'none'}</b></div>
    <div class="why">${f.why.length ? f.why.map(w => `<span>${w}</span>`).join('') : 'Clean shot — no modifiers.'}</div>
    <div class="why">Click the target to strike · Esc to cancel</div>`;
  el.classList.remove('hidden');
  ui.target = target;
}
function hideForecast() { $('forecast').classList.add('hidden'); ui.target = null; }

// ---------- selection & actions ----------
function clearSelection() {
  ui.selected = null; ui.mode = 'idle'; ui.moveTiles = null;
  ui.attackTiles = null; ui.abilityTiles = null; ui.path = null; ui.preMove = null;
  $('actions').classList.add('hidden');
  hideForecast();
}
function select(u) {
  clearSelection();
  ui.selected = u; ui.mode = 'idle';
  if (!u.moved) ui.moveTiles = reachable(g, u);
  showActions();
  sfx.select();
  log(`<b>${u.name}</b> — blue tiles: move · click a foe in range to attack · <b>✦ ${u.ability?.name || ''}</b>${u.cd ? ` (ready in ${u.cd})` : ' ready'} · flank foes for +hit & crit.`);
  refreshHud();
}
function showActions() {
  const u = ui.selected;
  if (!u) { $('actions').classList.add('hidden'); return; }
  $('actions').classList.remove('hidden');
  const ab = $('ability-btn');
  ab.innerHTML = `<kbd>2</kbd>✦ ${u.ability ? u.ability.name : 'Ability'}${u.cd ? ` (${u.cd})` : ''}`;
  ab.disabled = !u.ability || u.cd > 0;
  ab.classList.toggle('armed', ui.mode === 'ability');
  document.querySelector('[data-act="attack"]').classList.toggle('armed', ui.mode === 'attack');
  document.querySelector('[data-act="item"]').disabled = g.tonics <= 0 || u.hp >= u.maxHp;
  document.querySelector('[data-act="undo"]').disabled = !ui.preMove;
}

async function animateMove(u, path) {
  if (!path || path.length < 2) return;
  u.anim = true; sfx.move();
  for (let i = 1; i < path.length; i++) {
    const from = renderer.tileCenter(path[i - 1].x, path[i - 1].y, terrainAt(g, path[i - 1].x, path[i - 1].y).elev);
    const to = renderer.tileCenter(path[i].x, path[i].y, terrainAt(g, path[i].x, path[i].y).elev);
    const t0 = performance.now(), dur = shot ? 30 : 150;
    await new Promise(res => {
      const step = now => {
        const f = Math.min(1, (now - t0) / dur);
        u.px = from.x + (to.x - from.x) * f;
        u.py = from.y + (to.y - from.y) * f - Math.sin(f * Math.PI) * 9 * renderer.s;
        if (f < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
    u.x = path[i].x; u.y = path[i].y;
  }
  u.anim = false; u.px = undefined; u.py = undefined;
}

async function finishUnit(u) {
  u.acted = true; u.moved = true;
  clearSelection();
  refreshHud();
  if (await checkGameEnd()) return;
  if (living(g, 'hero').every(h => h.acted)) {
    log('All tidewardens have acted — the brine host moves…');
    await sleep(650);
    await enemyPhase();
  } else {
    const next = living(g, 'hero').find(h => !h.acted);
    if (next) select(next);
  }
}

async function doAttack(u, target) {
  ui.busy = true; hideForecast();
  const events = attack(g, u, target);
  await animateEvents(events, u);
  ui.busy = false;
  await finishUnit(u);
}

async function doAbility(u, tile) {
  ui.busy = true; hideForecast();
  const events = useAbility(g, u, tile);
  if (events[0]?.type === 'fail') {
    log('⚠ ' + events[0].why);
    ui.busy = false; return;
  }
  // Chain lightning arcs from the caster first.
  if (u.ability.id === 'chain' || u.ability.id === 'hexbolt') {
    const a = centerOf(u), t = renderer.tileCenter(tile.x, tile.y, terrainAt(g, tile.x, tile.y).elev);
    fx.arcs.push({ x1: a.x, y1: a.y - 52 * renderer.s, x2: t.x, y2: t.y - 40 * renderer.s, t: 0, life: 0.55, color: '#c9a7ff', seed: 7 });
    if (u.ability.id === 'rain') { /* handled below */ }
  }
  if (u.ability.id === 'rain') {
    for (let i = 0; i < 26; i++) {
      const t = renderer.tileCenter(tile.x, tile.y, 0);
      const x = t.x + (Math.random() - 0.5) * renderer.tw * 1.7;
      fx.projectiles.push({ x, y: t.y - 190 * renderer.s, vx: 60 * renderer.s, vy: 620 * renderer.s, t: 0, life: 0.32, color: '#ffe29a' });
    }
    sfx.shoot(); await sleep(340);
  }
  if (u.ability.id === 'maelstrom' || u.ability.id === 'tidalwave') {
    const a = centerOf(u);
    ring(a.x, a.y, '#7fd8ff'); burst(a.x, a.y - 24 * renderer.s, '#7fd8ff', 30, 200);
  }
  await animateEvents(events, u);
  ui.busy = false;
  await finishUnit(u);
}

async function onTileClick(tile) {
  if (!g || ui.busy || g.over || g.phase !== 'hero' || $('overlay').classList.contains('show')) return;
  initAudio();
  const clicked = unitAt(g, tile.x, tile.y);
  const u = ui.selected;

  if (u && ui.mode === 'ability') {
    const ok = (ui.abilityTiles || []).some(t => t.x === tile.x && t.y === tile.y);
    if (ok) { await doAbility(u, tile); return; }
    ui.mode = 'idle'; ui.abilityTiles = null; showActions();
  }
  if (u && clicked && clicked.side === 'foe' && inRange(g, u, clicked)) {
    await doAttack(u, clicked); return;
  }
  if (u && ui.moveTiles?.has(key(tile.x, tile.y)) && !(tile.x === u.x && tile.y === u.y)) {
    ui.busy = true;
    const spot = ui.moveTiles.get(key(tile.x, tile.y));
    ui.preMove = { x: u.x, y: u.y };
    ui.moveTiles = null; ui.path = null;
    await animateMove(u, spot.path);
    u.moved = true; ui.mode = 'moved';
    ui.busy = false;
    const t = terrainAt(g, u.x, u.y);
    log(`<b>${u.name}</b> moves to ${t.name.toLowerCase()}${t.cover ? ' (cover!)' : ''}${t.elev ? ' (high ground!)' : ''}. Now attack, use ✦, or Wait.`);
    if (await checkGameEnd()) return;
    showActions(); refreshHud();
    // Auto-arm attack if a foe is in range — one click less, forecast up.
    const foes = living(g, 'foe').filter(f => inRange(g, u, f));
    if (foes.length) { ui.attackTiles = foes.map(f => ({ x: f.x, y: f.y })); showForecast(u, foes[0]); }
    return;
  }
  if (clicked && clicked.side === 'hero' && !clicked.acted) { select(clicked); return; }
  if (clicked) { // inspect any unit
    clearSelection(); ui.selected = null;
    $('unit-card').innerHTML = unitCardHtml(clicked);
    $('unit-card').classList.remove('hidden');
    log(`<b>${clicked.name}</b> — ${CLASSES[clicked.cls].name}, ${clicked.hp}/${clicked.maxHp} HP.`);
    return;
  }
  clearSelection(); refreshHud();
}

async function enemyPhase() {
  if (g.over) return;
  clearSelection();
  ui.busy = true;
  banner('THE TIDE TURNS', 'Enemy Phase', 1200);
  sfx.enemyTurn();
  const up = beginPhase(g, 'foe');
  refreshHud();
  await sleep(500);
  await animateEvents(up);
  for (const foe of living(g, 'foe')) {
    if (g.over) break;
    if (!foe.alive || foe.acted) continue;
    const plan = planUnit(g, foe);
    if (plan?.dest && (plan.dest.x !== foe.x || plan.dest.y !== foe.y))
      await animateMove(foe, plan.dest.path);
    foe.moved = true;
    if (plan?.action === 'attack' && plan.target.alive) {
      await animateEvents(attack(g, foe, plan.target), foe);
    } else if (plan?.action === 'ability') {
      await animateEvents(useAbility(g, foe, plan.tile), foe);
    }
    foe.acted = true;
    refreshHud();
    await sleep(160);
  }
  ui.busy = false;
  if (await checkGameEnd()) return;
  const events = endFoePhase(g);
  banner('TURN ' + g.turn, 'Your Move', 1100);
  sfx.turn();
  await animateEvents(events);
  refreshHud();
  if (await checkGameEnd()) return;
  const first = living(g, 'hero').find(h => !h.acted);
  if (first) select(first);
  log(`Turn ${g.turn} — ${g.map.brief}`);
}

async function checkGameEnd() {
  const over = checkEnd(g);
  if (!over) return false;
  clearSelection(); refreshHud();
  await sleep(700);
  if (over.win) {
    sfx.victory();
    const stars = starsFor(g);
    progress.stars[g.map.id] = Math.max(progress.stars[g.map.id] || 0, stars);
    progress.unlocked = Math.max(progress.unlocked, Math.min(MAPS.length - 1, g.mapIndex + 1));
    for (const h of living(g, 'hero')) progress.levels[h.name] = Math.min(6, (progress.levels[h.name] || 1) + 1);
    save();
    showVictory(over, stars);
  } else {
    sfx.defeat();
    showDefeat(over);
  }
  return true;
}

// ---------- overlays ----------
function showOverlay(html, cls = '') {
  const o = $('overlay');
  o.innerHTML = `<div class="sheet ${cls}">${html}</div>`;
  o.classList.add('show');
}
function hideOverlay() { $('overlay').classList.remove('show'); $('overlay').innerHTML = ''; }

function showTitle() {
  const cards = MAPS.map((m, i) => {
    const locked = i > progress.unlocked;
    const stars = progress.stars[m.id] || 0;
    return `<button class="map-card" data-map="${i}" ${locked ? 'disabled' : ''}>
      <span class="num">MAP ${i + 1} · ${m.objective.toUpperCase()}</span>
      <h3>${locked ? '🔒 ' : ''}${m.title}</h3><p>${m.brief}</p>
      <div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div></button>`;
  }).join('');
  showOverlay(`
    <h1>TIDEBORNE</h1>
    <div class="tag">⚔ Siege of the Drowned Crown ⚔</div>
    <p>The Drowned King has raised his court from the sea floor. Six tidewardens hold the
    causeways of Vesskar — <b>flank</b> his host, seize the <b>high ground</b>, hide in the
    <b>mangroves</b>, and never end a turn in a whirlpool.</p>
    <div class="roster">
      <div><b>⚔ Kael</b>Tideblade</div><div><b>⚡ Mira</b>Stormcaller</div><div><b>🏹 Fen</b>Longbow</div>
      <div><b>✚ Sova</b>Tide Warden</div><div><b>🛡 Bram</b>Bulwark</div><div><b>🗡 Nyx</b>Shade</div>
    </div>
    <div class="map-row">${cards}</div>
    <button class="big-btn" id="ov-start">⚔ ${progress.unlocked ? 'Continue the siege' : 'Begin the siege'}</button>
    <button class="ghost-btn" id="ov-help">? How to play</button>`);
  $('ov-start').onclick = () => { initAudio(); sfx.click(); startMap(Math.min(progress.unlocked, MAPS.length - 1)); };
  $('ov-help').onclick = () => { initAudio(); showHelp(showTitle); };
  document.querySelectorAll('[data-map]').forEach(b => b.onclick = () => { initAudio(); startMap(Number(b.dataset.map)); });
}

function showHelp(back) {
  showOverlay(`
    <h2>How to play</h2><div class="tag">Win the tide, one turn at a time</div>
    <div class="help-grid">
      <div><b>Select &amp; move</b> — click a hero, then a blue tile. Move first, then act; <b>U</b> undoes the move.</div>
      <div><b>Attack</b> — click a foe in range. The forecast shows hit %, damage, crit and the counter before you commit.</div>
      <div><b>Flanking</b> — stand on opposite sides of a foe: +12 hit, +2 damage, +15 crit.</div>
      <div><b>Terrain</b> — mangrove &amp; reef give cover (−22 to be hit); dunes, bridges &amp; spires are high ground (+hit, +damage; bows +1 range from a spire). Shallows expose you; whirlpools bite; shrines heal.</div>
      <div><b>Abilities ✦</b> — every hero has one on a short cooldown: chain lightning, arrow rain, a mending tide, a shield slam…</div>
      <div><b>Threat ◎ (T)</b> — paint every tile the enemy can strike next turn. Plan around it.</div>
      <div><b>Keyboard</b> — arrows move the cursor, Enter selects, Tab cycles heroes, 1–4 actions, E ends the turn, H help.</div>
      <div><b>Campaign</b> — 4 maps, 3 stars each (win · beat par · nobody falls). Heroes level up between maps.</div>
    </div>
    <button class="big-btn" id="ov-back">Back to battle</button>`);
  $('ov-back').onclick = () => { sfx.click(); back ? back() : hideOverlay(); };
}

function showVictory(over, stars) {
  const last = g.mapIndex >= MAPS.length - 1;
  showOverlay(`
    <div class="tag">✦ Victory ✦</div>
    <h2>${g.map.title}</h2>
    <div class="victory-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
    <p>${over.why}<br>Won in <b>${g.turn} turns</b> (par ${g.map.par}) · ${g.kills} foes sunk ·
    ${g.heroesLost === 0 ? 'every tidewarden standing' : g.heroesLost + ' hero(es) fallen'}.
    ${last ? '<br><b>The crown sinks for good. Vesskar is free — thank you for playing!</b>' : 'Your heroes level up and sail on.'}</p>
    ${last ? '' : '<button class="big-btn" id="ov-next">Next map ➜</button>'}
    <button class="ghost-btn" id="ov-replay">↻ Replay</button>
    <button class="ghost-btn" id="ov-title">Campaign map</button>`, 'compact');
  if (!last) $('ov-next').onclick = () => startMap(g.mapIndex + 1);
  $('ov-replay').onclick = () => startMap(g.mapIndex);
  $('ov-title').onclick = showTitle;
}
function showDefeat(over) {
  showOverlay(`
    <div class="tag">🌊 Defeat 🌊</div>
    <h2>The tide takes another causeway</h2>
    <p>${over.why} The brine host keeps ${g.map.title} — for now.
    Tip: check the threat overlay (T), flank instead of charging, and let Bram take the hits.</p>
    <button class="big-btn" id="ov-retry">↻ Try again</button>
    <button class="ghost-btn" id="ov-title">Campaign map</button>`);
  $('ov-retry').onclick = () => startMap(g.mapIndex);
  $('ov-title').onclick = showTitle;
}

// ---------- game setup ----------
function startMap(i) {
  hideOverlay();
  g = newGame(i, seed + i * 131, progress.levels);
  clearSelection();
  ui.threat = null; $('threat-btn').classList.remove('on');
  banner('MAP ' + (i + 1), g.map.title, 1700);
  log(`<b>${g.map.title}</b> — ${g.map.brief} Click a hero to begin.`);
  refreshHud();
  const first = living(g, 'hero')[0];
  if (first) select(first);
}

// Staged scenes for the entry screenshots — real game state, real renders.
function stageShot(name) {
  if (name === 'campaign') {
    progress.unlocked = 3;
    progress.stars = { causeway: 3, beacon: 2, reef: 3 };
    g = newGame(0, seed, progress.levels);
    refreshHud(); showTitle();
    return;
  }
  if (name === 'victory') {
    g = newGame(3, seed, { Kael: 4, Mira: 4, Fen: 4, Sova: 4, Bram: 4, Nyx: 4 });
    g.turn = 8; g.kills = 7;
    g.over = { win: true, why: 'The Drowned King sinks beneath the waves!' };
    // Heroes ring the dais; the king is gone.
    const spots = [[5, 3], [4, 2], [6, 2], [5, 4], [4, 4], [6, 4]];
    living(g, 'hero').forEach((h, i) => { h.x = spots[i][0]; h.y = spots[i][1]; h.hp = Math.round(h.maxHp * 0.78); });
    living(g, 'foe').forEach(f => { f.alive = false; f.hp = 0; });
    refreshHud(); showVictory(g.over, 3);
    return;
  }
  // cover / ability: a mid-battle clash on the causeway, turn 4.
  g = newGame(0, seed, { Kael: 2, Mira: 2, Fen: 2, Sova: 2, Bram: 2, Nyx: 2 });
  g.turn = 4;
  const put = (name, x, y, hpFrac = 1) => {
    const u = g.units.find(v => v.name === name);
    u.x = x; u.y = y; u.hp = Math.max(1, Math.round(u.maxHp * hpFrac));
    return u;
  };
  put('Kael', 6, 5, 0.82); put('Bram', 4, 4, 0.9); put('Nyx', 8, 5, 0.74);
  put('Mira', 6, 3); put('Fen', 5, 2); put('Sova', 4, 6, 0.88);
  put('Skarn', 7, 5, 0.63); put('Old Coral', 8, 3, 0.71); put('Vetch', 8, 6, 0.8);
  put('Morra', 10, 3); put('Pell', 9, 2, 0.85); put('Sister Brine', 10, 5);
  const fen = g.units.find(v => v.name === 'Fen');
  const mira = g.units.find(v => v.name === 'Mira');
  const coral = g.units.find(v => v.name === 'Old Coral');
  if (name === 'ability') {
    select(mira);
    ui.mode = 'ability';
    ui.abilityTiles = abilityTargets(g, mira);
    // Frozen chain-lightning mid-arc, the moment every tactics fan loves.
    const a = renderer.tileCenter(mira.x, mira.y, 0), b = renderer.tileCenter(coral.x, coral.y, 0);
    const skarn = g.units.find(v => v.name === 'Skarn'), vetch = g.units.find(v => v.name === 'Vetch');
    const c1 = renderer.tileCenter(skarn.x, skarn.y, 0), c2 = renderer.tileCenter(vetch.x, vetch.y, 0);
    fx.arcs.push(
      { x1: a.x, y1: a.y - 56 * renderer.s, x2: b.x, y2: b.y - 44 * renderer.s, t: 0.05, life: 9, color: '#c9a7ff', seed: 3 },
      { x1: b.x, y1: b.y - 44 * renderer.s, x2: c1.x, y2: c1.y - 40 * renderer.s, t: 0.05, life: 9, color: '#c9a7ff', seed: 11 },
      { x1: c1.x, y1: c1.y - 40 * renderer.s, x2: c2.x, y2: c2.y - 40 * renderer.s, t: 0.05, life: 9, color: '#c9a7ff', seed: 23 },
    );
    burst(b.x, b.y - 40 * renderer.s, '#c9a7ff', 18, 130);
    floater(b.x, b.y - 96 * renderer.s, '⚡ CHAIN LIGHTNING', '#e1bee7', 25);
    banner('', '', 1); $('banner').classList.add('hidden');
    fx.floaters.forEach(f => { f.life = 9; f.t = 0.05; });
    fx.particles.forEach(p => { p.life = 9; p.t = 0.05; });
    log('<b>Mira</b> unleashes <b>Chain Lightning</b> — it arcs through the brine host!');
  } else {
    // Cover: Fen on the dune crest, bow drawn on Old Coral, forecast open,
    // threat overlay painting the danger, Kael flanking Skarn.
    select(fen);
    ui.attackTiles = living(g, 'foe').filter(f => inRange(g, fen, f)).map(f => ({ x: f.x, y: f.y }));
    showForecast(fen, coral);
    log('<b>Fen</b> draws on <b>Old Coral</b> from the dune crest — high ground, clean shot. Blue tiles: move range.');
  }
  refreshHud();
}

// ---------- input ----------
$('board').addEventListener('pointermove', e => {
  if (!g) return;
  const tile = renderer.screenToTile(e.clientX, e.clientY);
  ui.hover = tile;
  const u = ui.selected;
  if (u && tile && !ui.busy && g.phase === 'hero') {
    const foe = unitAt(g, tile.x, tile.y);
    if (foe && foe.side === 'foe' && inRange(g, u, foe)) showForecast(u, foe);
    else if (ui.mode !== 'moved') hideForecast();
    ui.path = ui.moveTiles?.get(key(tile.x, tile.y))?.path || null;
  }
  updateUnitCard();
});
$('board').addEventListener('pointerdown', e => {
  const tile = renderer.screenToTile(e.clientX, e.clientY);
  if (tile) { ui.cursor = tile; onTileClick(tile); }
});

document.querySelectorAll('#actions button').forEach(btn => {
  btn.onclick = async () => {
    initAudio();
    const u = ui.selected;
    if (!u || ui.busy) return;
    const act = btn.dataset.act;
    if (act === 'attack') {
      ui.mode = ui.mode === 'attack' ? 'idle' : 'attack';
      ui.attackTiles = ui.mode === 'attack'
        ? living(g, 'foe').filter(f => inRange(g, u, f)).map(f => ({ x: f.x, y: f.y })) : null;
      if (ui.mode === 'attack' && !ui.attackTiles.length) log(`<b>${u.name}</b> has no foe in range — move closer first.`);
      else if (ui.mode === 'attack') log('Click a red-ringed foe to strike.');
      showActions();
    } else if (act === 'ability') {
      if (!u.ability || u.cd > 0) return;
      const targets = abilityTargets(g, u);
      if (targets.length === 1 && targets[0].self) { await doAbility(u, targets[0]); return; }
      ui.mode = ui.mode === 'ability' ? 'idle' : 'ability';
      ui.abilityTiles = ui.mode === 'ability' ? targets : null;
      log(ui.mode === 'ability' ? `✦ <b>${u.ability.name}</b> — ${u.ability.desc} Click a purple tile.` : '');
      showActions();
    } else if (act === 'item') {
      if (g.tonics <= 0) return;
      g.tonics--;
      u.hp = Math.min(u.maxHp, u.hp + 12);
      const t = centerOf(u);
      burst(t.x, t.y - 26 * renderer.s, '#2ee6a8', 14, 80);
      floater(t.x, t.y - 88 * renderer.s, '🧪 +12 HP', '#2ee6a8', 20);
      sfx.heal();
      log(`<b>${u.name}</b> drinks a tide tonic (+12 HP). ${g.tonics} left.`);
      await finishUnit(u);
    } else if (act === 'wait') {
      log(`<b>${u.name}</b> holds position.`);
      await finishUnit(u);
    } else if (act === 'undo') {
      if (!ui.preMove) return;
      u.x = ui.preMove.x; u.y = ui.preMove.y; u.moved = false;
      ui.preMove = null; ui.mode = 'idle';
      ui.moveTiles = reachable(g, u);
      hideForecast(); ui.attackTiles = null;
      log(`<b>${u.name}</b> steps back. Choose another route.`);
      showActions(); refreshHud();
    }
  };
});

$('end-turn').onclick = async () => {
  if (!g || ui.busy || g.phase !== 'hero' || g.over) return;
  initAudio();
  log('You end the turn — the brine host moves…');
  await enemyPhase();
};
$('threat-btn').onclick = () => {
  initAudio();
  ui.threat = ui.threat ? null : threatTiles(g);
  $('threat-btn').classList.toggle('on', !!ui.threat);
  log(ui.threat ? '◎ Red tiles: everywhere the enemy can strike next turn.' : 'Threat overlay off.');
  sfx.click();
};
$('help-btn').onclick = () => { initAudio(); showHelp(null); };
$('sound-btn').onclick = e => {
  initAudio();
  e.currentTarget.textContent = toggleMute() ? '♪ Muted' : '♪ Sound';
};
$('restart-btn').onclick = () => { if (g) { initAudio(); startMap(g.mapIndex); } };

addEventListener('keydown', e => {
  if (!g) return;
  initAudio();
  const k = e.key.toLowerCase();
  if (k === 'h') { showHelp(null); return; }
  if ($('overlay').classList.contains('show')) {
    if (k === 'escape') hideOverlay();
    return;
  }
  if (k === 'escape') { clearSelection(); refreshHud(); return; }
  if (k === 't') { $('threat-btn').click(); return; }
  if (k === 'e') { $('end-turn').click(); return; }
  if (k === 'tab') {
    e.preventDefault();
    const ready = living(g, 'hero').filter(h => !h.acted);
    if (ready.length) {
      const i = ready.indexOf(ui.selected);
      select(ready[(i + 1) % ready.length]);
    }
    return;
  }
  const acts = { 1: 'attack', 2: 'ability', 3: 'item', 4: 'wait', u: 'undo' };
  if (acts[k]) { document.querySelector(`[data-act="${acts[k]}"]`)?.click(); return; }
  const dirs = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
  if (dirs[k]) {
    e.preventDefault();
    const cur = ui.cursor || (ui.selected ? { x: ui.selected.x, y: ui.selected.y } : { x: 5, y: 4 });
    ui.cursor = {
      x: Math.max(0, Math.min(11, cur.x + dirs[k][0])),
      y: Math.max(0, Math.min(8, cur.y + dirs[k][1])),
    };
    ui.hover = ui.cursor;
    updateUnitCard();
  }
  if (k === 'enter' && ui.cursor) onTileClick(ui.cursor);
});

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = shot ? 1 / 60 : Math.min(0.05, (now - last) / 1000);
  last = now;
  if (g) {
    for (const u of g.units) {
      if (u.flash > 0) u.flash -= dt;
      if (u.lunge) u.lunge = Math.min(1, u.lunge + dt * 3.4);
      if (u.deathT > 0) u.deathT -= dt * 0.8;
      if (!u.anim) { u.px = undefined; u.py = undefined; }
    }
    for (const p of fx.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; }
    for (const f of fx.floaters) { f.t += dt; f.y -= 34 * dt * renderer.s; }
    for (const a of fx.arcs) a.t += dt;
    for (const r of fx.rings) r.t += dt;
    for (const p of fx.projectiles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    fx.particles = fx.particles.filter(p => p.t < p.life);
    fx.floaters = fx.floaters.filter(f => f.t < f.life);
    fx.arcs = fx.arcs.filter(a => a.t < a.life);
    fx.rings = fx.rings.filter(r => r.t < r.life);
    fx.projectiles = fx.projectiles.filter(p => p.t < p.life);
    renderer.draw(g, ui, fx);
  }
  requestAnimationFrame(frame);
}

// Boot: a staged shot, or the title over a live board.
g = newGame(0, seed, progress.levels);
refreshHud();
if (shot) stageShot(shot);
else showTitle();
requestAnimationFrame(frame);
