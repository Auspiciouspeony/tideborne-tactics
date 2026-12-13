// Tideborne engine: pure game logic, no DOM. The UI and the headless
// playtest bot both drive this same code, so what the bot proves is what
// the player gets.
import { W, H, TERRAIN, CLASSES, HEROES, MAPS } from './data.js';

let uid = 1;
export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function makeRng(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function newGame(mapIndex = 0, seed = 1, levels = {}) {
  const map = MAPS[mapIndex];
  const units = [];
  HEROES.forEach((h, i) => {
    const c = CLASSES[h.cls], lvl = levels[h.name] || 1;
    units.push({
      id: uid++, side: 'hero', cls: h.cls, name: h.name, color: h.color, cape: h.cape,
      x: map.heroes[i][0], y: map.heroes[i][1], level: lvl,
      maxHp: c.hp + (lvl - 1) * 4, hp: c.hp + (lvl - 1) * 4,
      atk: c.atk + (lvl - 1), def: c.def + Math.floor((lvl - 1) / 2),
      move: c.move, range: c.range, crit: c.crit, icon: c.icon, kind: c.kind,
      ability: c.ability || null, healer: !!c.healer, flies: !!c.flies, boss: !!c.boss,
      acted: false, moved: false, cd: 0, shield: 0, burn: 0, stun: 0, alive: true,
    });
  });
  for (const f of map.foes) units.push(spawnFoe(f));
  return {
    map, mapIndex, units, turn: 1, phase: 'hero', rng: makeRng(seed),
    tonics: 2, log: [], over: null, wavesFired: [], kills: 0, heroesLost: 0,
  };
}

export function spawnFoe(f) {
  const c = CLASSES[f.cls];
  return {
    id: uid++, side: 'foe', cls: f.cls, name: f.name,
    color: f.cls === 'king' ? '#ffd166' : '#e0655a', cape: '#4a1420',
    x: f.x, y: f.y, level: c.boss ? 5 : 2,
    maxHp: c.hp, hp: c.hp, atk: c.atk, def: c.def,
    move: c.move, range: c.range, crit: c.crit, icon: c.icon, kind: c.kind,
    ability: c.ability || null, healer: !!c.healer, flies: !!c.flies, boss: !!c.boss,
    acted: false, moved: false, cd: 0, shield: 0, burn: 0, stun: 0, alive: true,
  };
}

export const terrainAt = (g, x, y) => TERRAIN[g.map.rows[y][x]];
export const unitAt = (g, x, y) => g.units.find(u => u.alive && u.x === x && u.y === y);
export const living = (g, side) => g.units.filter(u => u.alive && u.side === side);

// Dijkstra over terrain costs. Enemies block; allies can be passed through
// but not stopped on. Fliers pay 1 everywhere except sea stacks.
export function reachable(g, unit) {
  const start = key(unit.x, unit.y);
  const cost = new Map([[start, 0]]), prev = new Map();
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [c, x, y] = queue.shift();
    if (c > cost.get(key(x, y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const t = terrainAt(g, nx, ny);
      let step = unit.flies ? (t.cost >= 99 ? 99 : 1) : t.cost;
      const occ = unitAt(g, nx, ny);
      if (occ && occ.side !== unit.side) step = 99;
      if (step >= 99) continue;
      const nc = c + step;
      if (nc <= unit.move && nc < (cost.get(key(nx, ny)) ?? 1e9)) {
        cost.set(key(nx, ny), nc); prev.set(key(nx, ny), key(x, y));
        queue.push([nc, nx, ny]);
      }
    }
  }
  const out = new Map();
  for (const [k, c] of cost) {
    const [x, y] = k.split(',').map(Number);
    if (unitAt(g, x, y) && !(x === unit.x && y === unit.y)) continue;
    const path = []; let cur = k;
    while (cur) { const [px, py] = cur.split(',').map(Number); path.unshift({ x: px, y: py }); cur = prev.get(cur); }
    out.set(k, { x, y, cost: c, path });
  }
  return out;
}

// Flanking: an ally of the attacker standing on the far side of the target.
export function isFlanked(g, attacker, target) {
  const dx = Math.sign(target.x - attacker.x), dy = Math.sign(target.y - attacker.y);
  if (Math.abs(target.x - attacker.x) + Math.abs(target.y - attacker.y) !== 1) return false;
  const beyond = unitAt(g, target.x + dx, target.y + dy);
  return !!(beyond && beyond.side === attacker.side && beyond.id !== attacker.id);
}

export function maxRange(g, unit) {
  // High ground stretches a bow: +1 range from a spire.
  const bonus = unit.kind === 'bow' && terrainAt(g, unit.x, unit.y).elev >= 2 ? 1 : 0;
  return unit.range[1] + bonus;
}
export const inRange = (g, unit, target) => {
  const d = dist(unit, target);
  return d >= unit.range[0] && d <= maxRange(g, unit);
};

// The forecast the player sees before committing — and the exact numbers
// the attack then rolls against. `why` explains every modifier in words.
export function forecast(g, attacker, target, opts = {}) {
  const at = terrainAt(g, attacker.x, attacker.y), tt = terrainAt(g, target.x, target.y);
  const flank = isFlanked(g, attacker, target);
  const why = [];
  let hit = 88;
  if (flank) { hit += 12; why.push('flanking +12'); }
  if (at.elev > tt.elev) { hit += 8; why.push('high ground +8'); }
  if (tt.elev > at.elev) { hit -= 8; why.push('shooting uphill −8'); }
  if (tt.cover && !opts.ignoreCover) { hit -= tt.cover; why.push(`${tt.name} cover −${tt.cover}`); }
  if (tt.exposed) { hit += 10; why.push('target in shallows +10'); }
  if (target.stun > 0) { hit += 15; why.push('target stunned +15'); }
  hit = Math.max(5, Math.min(100, hit));
  let dmg = Math.max(1, attacker.atk - target.def + (flank ? 2 : 0) + (at.elev > tt.elev ? 1 : 0));
  if (opts.flatDamage) dmg = opts.flatDamage;
  const crit = Math.min(80, attacker.crit + (flank ? 15 : 0));
  const counter = !opts.noCounter && target.alive && inRange(g, target, attacker)
    ? forecastCounter(g, target, attacker) : null;
  return { hit, dmg, crit, flank, why, counter, lethal: dmg >= target.hp + target.shield };
}
function forecastCounter(g, a, t) {
  const f = forecast(g, a, t, { noCounter: true });
  return { hit: f.hit, dmg: Math.max(1, Math.ceil(f.dmg * 0.7)), crit: f.crit };
}

function hurt(g, unit, amount, events, source) {
  let left = amount;
  if (unit.shield > 0) {
    const absorbed = Math.min(unit.shield, left);
    unit.shield -= absorbed; left -= absorbed;
    if (absorbed) events.push({ type: 'shield', unit, amount: absorbed });
  }
  unit.hp -= left;
  events.push({ type: 'damage', unit, amount: left, source });
  if (unit.hp <= 0 && unit.alive) {
    unit.hp = 0; unit.alive = false;
    if (unit.side === 'foe') g.kills++; else g.heroesLost++;
    events.push({ type: 'death', unit });
  }
  return left;
}

// Resolve one attack. Returns an event list the UI animates and logs.
export function attack(g, attacker, target, opts = {}) {
  const f = forecast(g, attacker, target, opts);
  const events = [{ type: 'attack', attacker, target, forecast: f }];
  const roll = g.rng() * 100;
  if (opts.alwaysHit || roll < f.hit) {
    const crit = opts.alwaysCrit || g.rng() * 100 < f.crit;
    const variance = opts.flatDamage ? 0 : Math.floor(g.rng() * 5) - 2;
    const dmg = Math.max(1, Math.round((f.dmg + variance) * (crit ? 1.6 : 1)));
    events.push({ type: crit ? 'crit' : 'hit', attacker, target, amount: dmg });
    hurt(g, target, dmg, events, attacker);
  } else {
    events.push({ type: 'miss', attacker, target, why: f.why });
  }
  if (target.alive && f.counter && !opts.noCounter) {
    events.push({ type: 'counter', attacker: target, target: attacker });
    if (g.rng() * 100 < f.counter.hit) {
      const crit = g.rng() * 100 < f.counter.crit;
      const dmg = Math.max(1, Math.round(f.counter.dmg * (crit ? 1.6 : 1)));
      events.push({ type: crit ? 'crit' : 'hit', attacker: target, target: attacker, amount: dmg, counter: true });
      hurt(g, attacker, dmg, events, target);
    } else events.push({ type: 'miss', attacker: target, target: attacker, counter: true });
  }
  checkEnd(g, events);
  return events;
}

export function useAbility(g, unit, targetTile) {
  const ab = unit.ability;
  if (!ab || unit.cd > 0) return [{ type: 'fail', why: 'Ability not ready' }];
  const events = [{ type: 'ability', unit, ability: ab, tile: targetTile }];
  const foesNear = (x, y, r) => living(g, unit.side === 'hero' ? 'foe' : 'hero')
    .filter(u => Math.abs(u.x - x) + Math.abs(u.y - y) <= r);
  switch (ab.id) {
    case 'maelstrom':
      for (const foe of foesNear(unit.x, unit.y, 1)) hurt(g, foe, 8, events, unit);
      break;
    case 'chain': {
      const first = unitAt(g, targetTile.x, targetTile.y);
      if (!first) return [{ type: 'fail', why: 'Pick a target' }];
      hurt(g, first, 9, events, unit);
      const others = foesNear(first.x, first.y, 2).filter(u => u.id !== first.id)
        .sort((a, b) => dist(first, a) - dist(first, b));
      if (others[0]) { events.push({ type: 'arc', from: first, to: others[0] }); hurt(g, others[0], 6, events, unit); }
      if (others[1]) { events.push({ type: 'arc', from: others[0], to: others[1] }); hurt(g, others[1], 4, events, unit); }
      break;
    }
    case 'rain':
      for (const foe of living(g, 'foe').filter(u => Math.abs(u.x - targetTile.x) <= 1 && Math.abs(u.y - targetTile.y) <= 1))
        hurt(g, foe, 7, events, unit);
      break;
    case 'mend': {
      const ally = unitAt(g, targetTile.x, targetTile.y);
      if (!ally || ally.side !== unit.side) return [{ type: 'fail', why: 'Pick an ally' }];
      ally.hp = Math.min(ally.maxHp, ally.hp + 14); ally.shield += 6;
      events.push({ type: 'heal', unit: ally, amount: 14 });
      break;
    }
    case 'darkmend': {
      const ally = unitAt(g, targetTile.x, targetTile.y);
      if (!ally) return [{ type: 'fail', why: 'Pick an ally' }];
      ally.hp = Math.min(ally.maxHp, ally.hp + 12);
      events.push({ type: 'heal', unit: ally, amount: 12 });
      break;
    }
    case 'slam': {
      const foe = unitAt(g, targetTile.x, targetTile.y);
      if (!foe) return [{ type: 'fail', why: 'Pick a target' }];
      hurt(g, foe, 6, events, unit);
      if (foe.alive) { foe.stun = 1; events.push({ type: 'stun', unit: foe }); }
      break;
    }
    case 'vanish': {
      const foe = unitAt(g, targetTile.x, targetTile.y);
      if (!foe) return [{ type: 'fail', why: 'Pick a target' }];
      // Blink to a free tile beside the foe, preferring the flank side.
      const spots = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => ({ x: foe.x + dx, y: foe.y + dy }))
        .filter(p => inBounds(p.x, p.y) && !unitAt(g, p.x, p.y) && terrainAt(g, p.x, p.y).cost < 99);
      if (!spots.length) return [{ type: 'fail', why: 'No room to blink in' }];
      unit.x = spots[0].x; unit.y = spots[0].y;
      events.push({ type: 'blink', unit });
      events.push(...attack(g, unit, foe, { alwaysCrit: true, alwaysHit: true, noCounter: true }));
      break;
    }
    case 'hexbolt': {
      const foe = unitAt(g, targetTile.x, targetTile.y);
      if (!foe) return [{ type: 'fail', why: 'Pick a target' }];
      hurt(g, foe, 7, events, unit);
      if (foe.alive) { foe.burn = 2; events.push({ type: 'burn', unit: foe }); }
      break;
    }
    case 'tidalwave':
      for (const hero of foesNear(unit.x, unit.y, 2)) {
        hurt(g, hero, 9, events, unit);
        const dx = Math.sign(hero.x - unit.x), dy = Math.sign(hero.y - unit.y);
        const nx = hero.x + dx, ny = hero.y + dy;
        if (hero.alive && inBounds(nx, ny) && !unitAt(g, nx, ny) && terrainAt(g, nx, ny).cost < 99) {
          hero.x = nx; hero.y = ny; events.push({ type: 'push', unit: hero });
        }
      }
      break;
  }
  unit.cd = ab.cd;
  checkEnd(g, events);
  return events;
}

// Which tiles an ability can be aimed at (for UI highlighting + AI).
export function abilityTargets(g, unit) {
  if (!unit.ability || unit.cd > 0) return [];
  const id = unit.ability.id, out = [];
  const foeSide = unit.side === 'hero' ? 'foe' : 'hero';
  if (id === 'maelstrom' || id === 'tidalwave') return [{ x: unit.x, y: unit.y, self: true }];
  if (id === 'mend' || id === 'darkmend')
    return living(g, unit.side).filter(u => dist(unit, u) <= 3 && (u.hp < u.maxHp || id === 'mend'))
      .map(u => ({ x: u.x, y: u.y, unit: u }));
  if (id === 'slam')
    return living(g, foeSide).filter(u => dist(unit, u) === 1).map(u => ({ x: u.x, y: u.y, unit: u }));
  if (id === 'vanish')
    return living(g, foeSide).filter(u => dist(unit, u) <= 4).map(u => ({ x: u.x, y: u.y, unit: u }));
  if (id === 'rain') {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if (dist(unit, { x, y }) >= 2 && dist(unit, { x, y }) <= 5) out.push({ x, y });
    return out;
  }
  // chain / hexbolt: ranged foe targets
  return living(g, foeSide).filter(u => inRange(g, unit, u) || dist(unit, u) <= 3)
    .map(u => ({ x: u.x, y: u.y, unit: u }));
}

export function checkEnd(g, events = []) {
  if (g.over) return g.over;
  const heroes = living(g, 'hero'), foes = living(g, 'foe');
  if (!heroes.length) g.over = { win: false, why: 'The tidewardens have fallen.' };
  else if (g.map.objective === 'boss' && !foes.some(u => u.boss))
    g.over = { win: true, why: 'The Drowned King sinks beneath the waves!' };
  else if (g.map.objective === 'rout' && !foes.length)
    g.over = { win: true, why: 'The causeway is ours — the brine host is routed!' };
  else if (g.map.objective === 'seize' && heroes.some(u => g.map.rows[u.y][u.x] === 's'))
    g.over = { win: true, why: 'The beacon blazes again over Vesskar!' };
  else if (g.map.objective === 'survive' && g.turn > g.map.surviveTurns)
    g.over = { win: true, why: 'Dawn breaks. The reef gate held!' };
  if (g.over) events.push({ type: 'end', ...g.over });
  return g.over;
}

export function starsFor(g) {
  if (!g.over?.win) return 0;
  let s = 1;
  if (g.turn <= g.map.par) s++;
  if (g.heroesLost === 0) s++;
  return s;
}

// Start-of-side upkeep: cooldowns, burn, shrine healing, whirlpools, stun.
export function beginPhase(g, side) {
  const events = [];
  g.phase = side;
  for (const u of living(g, side)) {
    u.acted = false; u.moved = false;
    if (u.cd > 0) u.cd--;
    const t = terrainAt(g, u.x, u.y);
    if (t.heal && u.hp < u.maxHp) { u.hp = Math.min(u.maxHp, u.hp + t.heal); events.push({ type: 'heal', unit: u, amount: t.heal, shrine: true }); }
    if (t.hurt) { events.push({ type: 'whirlpool', unit: u }); hurt(g, u, t.hurt, events, null); }
    if (u.burn > 0 && u.alive) { u.burn--; events.push({ type: 'burnTick', unit: u }); hurt(g, u, 3, events, null); }
    if (u.stun > 0) { u.stun--; u.acted = true; u.moved = true; events.push({ type: 'stunned', unit: u }); }
  }
  if (side === 'foe' && g.map.waves) {
    for (const wave of g.map.waves) {
      if (wave.turn === g.turn && !g.wavesFired.includes(wave.turn)) {
        g.wavesFired.push(wave.turn);
        for (const f of wave.foes) {
          let spot = { x: f.x, y: f.y };
          if (unitAt(g, spot.x, spot.y)) {
            outer: for (let r = 1; r < 4; r++)
              for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
                if (Math.abs(x - f.x) + Math.abs(y - f.y) === r && !unitAt(g, x, y) && terrainAt(g, x, y).cost < 99) { spot = { x, y }; break outer; }
          }
          const u = spawnFoe({ ...f, ...spot }); u.acted = true; u.moved = true; // arrive, act next turn
          g.units.push(u); events.push({ type: 'reinforce', unit: u });
        }
      }
    }
  }
  checkEnd(g, events);
  return events;
}

export function endHeroPhase(g) {
  const events = beginPhase(g, 'foe');
  return events;
}
export function endFoePhase(g) {
  g.turn++;
  const events = beginPhase(g, 'hero');
  checkEnd(g, events);
  return events;
}

// ---- Enemy AI (also drives the playtest bot for heroes) -----------------
// Score every reachable tile × every action from it, take the best.
// Values kills, expected damage, healing, cover/high ground, and not
// standing in a whirlpool or in front of the whole enemy team.
export function planUnit(g, unit) {
  const foeSide = unit.side === 'hero' ? 'foe' : 'hero';
  const foes = living(g, foeSide), allies = living(g, unit.side);
  const spots = reachable(g, unit);
  let best = null;
  const consider = (score, plan) => { if (!best || score > best.score) best = { score, ...plan }; };

  for (const spot of spots.values()) {
    const ghost = { ...unit, x: spot.x, y: spot.y };
    const t = terrainAt(g, spot.x, spot.y);
    let base = t.cover * 0.06 + t.elev * 1.6 + (t.heal ? 2 : 0) - (t.hurt ? 9 : 0) - (t.exposed ? 2.5 : 0);
    // Mild pull toward the action so idle units advance instead of camping.
    const nearest = Math.min(...foes.map(f => dist(ghost, f)), 99);
    base -= nearest * 0.55;
    // Danger: expected incoming damage if every foe in reach swings.
    let danger = 0;
    for (const f of foes) if (dist(ghost, f) <= f.move + f.range[1]) danger += Math.max(0, f.atk - unit.def) * 0.35;
    base -= Math.min(danger, unit.hp) * (unit.hp < unit.maxHp * 0.4 ? 0.5 : 0.16);

    consider(base, { dest: spot, action: 'wait' });

    for (const foe of foes) {
      if (!inRange(g, ghost, foe)) continue;
      const f = forecast(g, ghost, foe);
      let score = base + (f.hit / 100) * f.dmg * 1.15 + (f.crit / 100) * f.dmg * 0.5;
      if (f.lethal) score += 26;
      if (f.flank) score += 3;
      if (foe.healer) score += 4;
      if (f.counter) score -= (f.counter.hit / 100) * f.counter.dmg * 0.8;
      consider(score, { dest: spot, action: 'attack', target: foe });
    }

    if (unit.ability && unit.cd === 0) {
      const id = unit.ability.id;
      if (id === 'maelstrom' || id === 'tidalwave') {
        const n = foes.filter(f => dist(ghost, f) <= (id === 'maelstrom' ? 1 : 2)).length;
        if (n) consider(base + n * 9, { dest: spot, action: 'ability', tile: spot });
      } else if (id === 'mend' || id === 'darkmend') {
        for (const ally of allies) {
          const missing = ally.maxHp - ally.hp;
          if (missing > 4 && dist(ghost, ally) <= 3)
            consider(base + Math.min(missing, 14) * 1.2, { dest: spot, action: 'ability', tile: { x: ally.x, y: ally.y } });
        }
      } else if (id === 'slam') {
        for (const foe of foes) if (dist(ghost, foe) === 1)
          consider(base + 6 + (foe.boss ? 2 : 7), { dest: spot, action: 'ability', tile: { x: foe.x, y: foe.y } });
      } else if (id === 'chain' || id === 'hexbolt') {
        for (const foe of foes) if (dist(ghost, foe) <= 3) {
          const arcs = id === 'chain' ? foes.filter(o => o.id !== foe.id && dist(foe, o) <= 2).length : 0;
          consider(base + 9 + arcs * 5, { dest: spot, action: 'ability', tile: { x: foe.x, y: foe.y } });
        }
      } else if (id === 'rain') {
        for (const foe of foes) {
          const n = foes.filter(o => Math.abs(o.x - foe.x) <= 1 && Math.abs(o.y - foe.y) <= 1).length;
          if (dist(ghost, foe) >= 2 && dist(ghost, foe) <= 5)
            consider(base + n * 7.5, { dest: spot, action: 'ability', tile: { x: foe.x, y: foe.y } });
        }
      } else if (id === 'vanish') {
        for (const foe of foes) if (dist(ghost, foe) <= 4)
          consider(base + unit.atk * 1.5 + (foe.hp <= unit.atk ? 20 : 0),
            { dest: spot, action: 'ability', tile: { x: foe.x, y: foe.y } });
      }
    }
    // Seize objective: stepping on the shrine is the whole game.
    if (unit.side === 'hero' && g.map.objective === 'seize' && g.map.rows[spot.y][spot.x] === 's')
      consider(999, { dest: spot, action: 'wait' });
  }
  return best;
}

// Execute a plan instantly (bot / tests). The UI animates the same steps.
export function executePlan(g, unit, plan) {
  const events = [];
  if (plan.dest && (plan.dest.x !== unit.x || plan.dest.y !== unit.y)) {
    events.push({ type: 'move', unit, path: plan.dest.path });
    unit.x = plan.dest.x; unit.y = plan.dest.y; unit.moved = true;
  }
  if (plan.action === 'attack' && plan.target.alive)
    events.push(...attack(g, unit, plan.target));
  else if (plan.action === 'ability')
    events.push(...useAbility(g, unit, plan.tile));
  unit.acted = true; unit.moved = true;
  checkEnd(g, events);
  return events;
}

// Every tile any foe could strike next turn (threat overlay).
export function threatTiles(g) {
  const out = new Set();
  for (const foe of living(g, 'foe')) {
    if (foe.stun > 0) continue;
    for (const spot of reachable(g, foe).values())
      for (let dy = -foe.range[1]; dy <= foe.range[1]; dy++)
        for (let dx = -foe.range[1]; dx <= foe.range[1]; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d >= foe.range[0] && d <= foe.range[1] && inBounds(spot.x + dx, spot.y + dy))
            out.add(key(spot.x + dx, spot.y + dy));
        }
  }
  return out;
}
