// Tideborne renderer: an isometric canvas scene. Sunset sea, extruded
// island tiles with real elevation, hand-drawn vector units (a distinct
// silhouette per class), animated water, particles and floating combat text.
import { W, H, TERRAIN } from './data.js';
import { terrainAt, key } from './engine.js';

const TOP = {
  '.': '#2f9e68', ',': '#dfc078', 'f': '#1f6b4a', 'h': '#cfa14e', '^': '#7e8fa8',
  '~': '#1787a8', 'r': '#1d8aa8', 'b': '#a67c44', 's': '#e0aa3e', 'x': '#0f5a72',
  '#': '#6b7a8d', 'o': '#7b5ea7',
};
const SIDE_L = '#7a5a3a', SIDE_R = '#5d422a';

function hash(x, y, n = 0) {
  let h = (x * 374761393 + y * 668265263 + n * 974634211) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.time = 0; this.shake = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.w = innerWidth; this.h = innerHeight;
    this.cv.width = this.w * dpr; this.cv.height = this.h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = Math.min(this.w / 1280, this.h / 720);
    this.tw = 103 * s; this.th = 51.5 * s; this.s = s;
    this.ox = this.w / 2; this.oy = 100 * s + (this.h - 720 * s) / 2;
  }
  tileCenter(x, y, elev = 0) {
    return {
      x: this.ox + (x - y) * this.tw / 2,
      y: this.oy + (x + y) * this.th / 2 - elev * 17 * this.s,
    };
  }
  screenToTile(mx, my) {
    // Invert the iso projection, then verify against nearby diamonds
    // (elevation shifts a tile up, so test candidates properly).
    let best = null, bestD = 1e9;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = this.tileCenter(x, y, 0);
      const d = Math.abs(mx - c.x) / (this.tw / 2) + Math.abs(my - (c.y - 8 * this.s)) / (this.th / 2);
      if (d < bestD) { bestD = d; best = { x, y }; }
    }
    return bestD <= 1.6 ? best : null;
  }
  diamond(cx, cy, scale = 1) {
    const ctx = this.ctx, w = this.tw / 2 * scale, h = this.th / 2 * scale;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h); ctx.lineTo(cx + w, cy); ctx.lineTo(cx, cy + h); ctx.lineTo(cx - w, cy);
    ctx.closePath();
  }

  draw(g, ui, fx) {
    const ctx = this.ctx;
    this.time += 1 / 60;
    ctx.save();
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= 0.86;
    }
    this.drawBackdrop();
    this.drawIsland(g, ui);
    this.drawHighlights(g, ui);
    const units = [...g.units].filter(u => u.alive || u.deathT > 0)
      .sort((a, b) => (a.x + a.y) - (b.x + b.y));
    for (const u of units) this.drawUnit(g, u, ui);
    this.drawFx(fx);
    ctx.restore();
    // Vignette to pull the eye to the board.
    const vg = ctx.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.42, this.w / 2, this.h / 2, this.h * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,18,26,0.42)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, this.w, this.h);
  }

  drawBackdrop() {
    const ctx = this.ctx, { w, h, s } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#123a5c'); sky.addColorStop(0.34, '#1b6a7d');
    sky.addColorStop(0.52, '#e8906f'); sky.addColorStop(0.60, '#f4b183');
    sky.addColorStop(0.63, '#17708c'); sky.addColorStop(1, '#07374d');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    // Sun with glow, low over the horizon.
    const sunX = w * 0.885, sunY = h * 0.30;
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190 * s);
    glow.addColorStop(0, 'rgba(255,214,140,0.95)'); glow.addColorStop(0.25, 'rgba(255,170,90,0.45)');
    glow.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = glow; ctx.fillRect(sunX - 200 * s, sunY - 200 * s, 400 * s, 400 * s);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.arc(sunX, sunY, 30 * s, 0, 7); ctx.fill();
    // Distant isles + a far beacon.
    ctx.fillStyle = 'rgba(16,58,78,0.55)';
    for (const [ix, iw, ih] of [[0.06, 0.20, 0.055], [0.30, 0.13, 0.038], [0.60, 0.16, 0.045], [0.90, 0.18, 0.06]]) {
      ctx.beginPath();
      ctx.moveTo(w * ix, h * 0.625);
      ctx.quadraticCurveTo(w * (ix + iw / 2), h * (0.625 - ih * 2), w * (ix + iw), h * 0.625);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,209,102,0.9)';
    ctx.beginPath(); ctx.arc(w * 0.365, h * 0.548, 3.2 * s, 0, 7); ctx.fill();
    // Clouds drifting.
    ctx.fillStyle = 'rgba(255,226,200,0.30)';
    for (let i = 0; i < 7; i++) {
      const cx = ((hash(i, 7) * 1.3 + this.time * 0.004 * (1 + i % 3)) % 1.25 - 0.12) * w;
      const cy = h * (0.10 + hash(i, 3) * 0.30), cw = (60 + hash(i, 5) * 90) * s;
      for (const [dx, dy, r] of [[0, 0, 0.32], [-0.3, 0.08, 0.24], [0.3, 0.08, 0.26], [0.05, -0.12, 0.22]]) {
        ctx.beginPath(); ctx.ellipse(cx + dx * cw, cy + dy * cw, r * cw, r * cw * 0.42, 0, 0, 7); ctx.fill();
      }
    }
    // Birds.
    ctx.strokeStyle = 'rgba(10,40,55,0.8)'; ctx.lineWidth = 2 * s; ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const bx = ((hash(i, 11) + this.time * 0.012) % 1.2 - 0.1) * w;
      const by = h * (0.16 + hash(i, 13) * 0.22) + Math.sin(this.time * 2 + i) * 4 * s;
      const flap = Math.sin(this.time * 7 + i * 1.7) * 5 * s;
      ctx.beginPath();
      ctx.moveTo(bx - 9 * s, by + flap); ctx.quadraticCurveTo(bx - 3 * s, by - 3 * s, bx, by);
      ctx.quadraticCurveTo(bx + 3 * s, by - 3 * s, bx + 9 * s, by + flap);
      ctx.stroke();
    }
    // Sea sparkle + sun glitter path.
    for (let i = 0; i < 130; i++) {
      const x = hash(i, 21) * w, y = h * 0.63 + hash(i, 23) * h * 0.37;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(this.time * 1.6 + i * 2.3));
      const nearSun = Math.max(0, 1 - Math.abs(x - sunX) / (w * 0.16));
      ctx.fillStyle = `rgba(255,${205 + nearSun * 40},150,${(0.10 + nearSun * 0.5) * tw})`;
      const len = (7 + hash(i, 27) * 16 + nearSun * 22) * s;
      ctx.fillRect(x - len / 2, y, len, 2 * s);
    }
    // Rolling wave strokes on the open sea.
    ctx.strokeStyle = 'rgba(160,230,230,0.20)'; ctx.lineWidth = 2 * s;
    for (let i = 0; i < 26; i++) {
      const x = hash(i, 31) * w, y = h * 0.65 + hash(i, 33) * h * 0.34;
      const ph = Math.sin(this.time * 1.3 + i * 1.9) * 6 * s;
      ctx.beginPath(); ctx.arc(x + ph, y, 13 * s, Math.PI * 1.08, Math.PI * 1.55); ctx.stroke();
    }
  }

  drawIsland(g, ui) {
    const ctx = this.ctx, s = this.s;
    // Soft shadow the island casts on the sea.
    const c = this.tileCenter(W / 2 - 0.5, H / 2 - 0.5);
    ctx.fillStyle = 'rgba(3,30,42,0.30)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y + 58 * s, this.tw * 5.2, this.th * 3.0, 0, 0, 7); ctx.fill();

    const tiles = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) tiles.push({ x, y });
    tiles.sort((a, b) => (a.x + a.y) - (b.x + b.y));
    for (const { x, y } of tiles) {
      const ch = g.map.rows[y][x], t = TERRAIN[ch];
      const ctr = this.tileCenter(x, y, t.elev);
      const depth = (13 + t.elev * 17) * s;
      const w2 = this.tw / 2, h2 = this.th / 2;
      const watery = ch === '~' || ch === 'r' || ch === 'x';
      if (!watery) {
        // Extruded sides: left face then right face.
        ctx.fillStyle = SIDE_L;
        ctx.beginPath();
        ctx.moveTo(ctr.x - w2, ctr.y); ctx.lineTo(ctr.x, ctr.y + h2);
        ctx.lineTo(ctr.x, ctr.y + h2 + depth); ctx.lineTo(ctr.x - w2, ctr.y + depth);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = SIDE_R;
        ctx.beginPath();
        ctx.moveTo(ctr.x + w2, ctr.y); ctx.lineTo(ctr.x, ctr.y + h2);
        ctx.lineTo(ctr.x, ctr.y + h2 + depth); ctx.lineTo(ctr.x + w2, ctr.y + depth);
        ctx.closePath(); ctx.fill();
        // Strata lines on the cliff.
        ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1.4 * s;
        for (let i = 1; i <= 2; i++) {
          const yy = ctr.y + depth * i / 3;
          ctx.beginPath(); ctx.moveTo(ctr.x - w2, yy); ctx.lineTo(ctr.x, yy + h2); ctx.lineTo(ctr.x + w2, yy); ctx.stroke();
        }
      }
      // Top face with a gentle two-tone checker for grid readability.
      const checker = (x + y) % 2 === 0;
      ctx.fillStyle = TOP[ch];
      this.diamond(ctr.x, ctr.y); ctx.fill();
      if (checker && !watery) { ctx.fillStyle = 'rgba(255,255,255,0.07)'; this.diamond(ctr.x, ctr.y); ctx.fill(); }
      if (watery) {
        ctx.fillStyle = `rgba(190,240,255,${0.10 + 0.07 * Math.sin(this.time * 2 + x + y)})`;
        this.diamond(ctr.x, ctr.y, 0.86); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(6,40,50,0.30)'; ctx.lineWidth = 1.2 * s;
      this.diamond(ctr.x, ctr.y); ctx.stroke();
      this.decorate(ch, ctr, x, y);
    }
  }

  decorate(ch, c, x, y) {
    const ctx = this.ctx, s = this.s, t = this.time;
    const rnd = n => hash(x, y, n);
    if (ch === '.' || ch === 'h') { // grass tufts / dune ripples
      ctx.strokeStyle = ch === 'h' ? 'rgba(160,120,50,0.55)' : 'rgba(20,110,70,0.7)';
      ctx.lineWidth = 1.8 * s; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const gx = c.x + (rnd(i) - 0.5) * this.tw * 0.55, gy = c.y + (rnd(i + 9) - 0.5) * this.th * 0.5;
        ctx.beginPath(); ctx.moveTo(gx, gy);
        ctx.quadraticCurveTo(gx + 2 * s, gy - 6 * s, gx + (rnd(i + 3) - 0.2) * 7 * s, gy - 9 * s); ctx.stroke();
      }
    } else if (ch === 'f') { // mangrove: trunk + layered canopy
      for (const [dx, dy, sc] of [[-14, 2, 0.8], [12, -3, 1], [0, 8, 0.65]]) {
        const tx = c.x + dx * s, ty = c.y + dy * s;
        ctx.strokeStyle = '#5d422a'; ctx.lineWidth = 4 * s;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, ty - 9 * s * sc); ctx.stroke();
        for (const [ox, oy, r, col] of [[0, -17, 18, '#1e6b4a'], [-11, -11, 13, '#27855c'], [11, -12, 13, '#2f9e6b'], [0, -24, 12, '#37b57d']]) {
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(tx + ox * s * sc, ty + oy * s * sc, r * s * sc, 0, 7); ctx.fill();
        }
      }
    } else if (ch === '^') { // beacon spire with a living flame
      ctx.fillStyle = '#76879c';
      ctx.beginPath();
      ctx.moveTo(c.x - 17 * s, c.y + 4 * s); ctx.lineTo(c.x, c.y - 34 * s); ctx.lineTo(c.x + 17 * s, c.y + 4 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#93a5bb';
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 34 * s); ctx.lineTo(c.x + 17 * s, c.y + 4 * s); ctx.lineTo(c.x, c.y + 4 * s);
      ctx.closePath(); ctx.fill();
      const fl = 1 + Math.sin(t * 9 + x) * 0.18;
      const fg = ctx.createRadialGradient(c.x, c.y - 42 * s, 1, c.x, c.y - 42 * s, 30 * s);
      fg.addColorStop(0, 'rgba(255,220,140,0.95)'); fg.addColorStop(1, 'rgba(255,150,50,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(c.x, c.y - 42 * s, 30 * s, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffb347';
      ctx.beginPath(); ctx.ellipse(c.x, c.y - 42 * s, 6 * s * fl, 11 * s * fl, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.ellipse(c.x, c.y - 40 * s, 3 * s, 6 * s * fl, 0, 0, 7); ctx.fill();
    } else if (ch === 'r') { // coral branches
      for (let i = 0; i < 4; i++) {
        const cx = c.x + (rnd(i) - 0.5) * this.tw * 0.5, cy = c.y + (rnd(i + 4) - 0.5) * this.th * 0.45;
        ctx.strokeStyle = i % 2 ? '#ff8fa3' : '#ff6b81'; ctx.lineWidth = 3.4 * s; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx, cy);
        ctx.lineTo(cx - 4 * s, cy - 10 * s); ctx.moveTo(cx, cy); ctx.lineTo(cx + 5 * s, cy - 12 * s);
        ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 14 * s); ctx.stroke();
        ctx.fillStyle = '#ffd6dd';
        ctx.beginPath(); ctx.arc(cx, cy - 14 * s, 2.6 * s, 0, 7); ctx.fill();
      }
    } else if (ch === 'b') { // bridge planks + rails
      ctx.strokeStyle = 'rgba(90,60,30,0.75)'; ctx.lineWidth = 2.4 * s;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(c.x + i * 9 * s - 12 * s, c.y + i * 4.5 * s + 6 * s);
        ctx.lineTo(c.x + i * 9 * s + 12 * s, c.y + i * 4.5 * s - 6 * s);
        ctx.stroke();
      }
    } else if (ch === 's' || ch === 'o') { // shrine / dais rune circle
      const pulse = 0.75 + 0.25 * Math.sin(t * 3);
      ctx.strokeStyle = ch === 's' ? `rgba(255,240,190,${pulse})` : `rgba(220,190,255,${pulse})`;
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, this.tw * 0.30, this.th * 0.30, 0, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(c.x, c.y, this.tw * 0.19, this.th * 0.19, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = ch === 's' ? '#fff7d6' : '#e9dcff';
      ctx.font = `${19 * s}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ch === 's' ? '✦' : '♛', c.x, c.y - 1 * s);
      for (let i = 0; i < 4; i++) { // rising motes
        const my = c.y - ((t * 14 + i * 13 + x * 7) % 34) * s;
        ctx.fillStyle = `rgba(255,240,190,${0.8 - ((t * 14 + i * 13) % 34) / 44})`;
        ctx.beginPath(); ctx.arc(c.x + Math.sin(t * 2 + i * 2) * 14 * s, my, 2.2 * s, 0, 7); ctx.fill();
      }
    } else if (ch === 'x') { // whirlpool spiral
      ctx.strokeStyle = 'rgba(220,250,255,0.8)'; ctx.lineWidth = 2.6 * s; ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const r = (7 + i * 8) * s, a0 = t * (2.6 - i * 0.5) + i * 2.1;
        ctx.beginPath(); ctx.ellipse(c.x, c.y, r * 1.7, r * 0.85, 0, a0, a0 + 3.6); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(4,40,55,0.85)';
      ctx.beginPath(); ctx.ellipse(c.x, c.y, 7 * s, 3.6 * s, 0, 0, 7); ctx.fill();
    } else if (ch === '#') { // sea stack
      ctx.fillStyle = '#7c8b9e';
      ctx.beginPath();
      ctx.moveTo(c.x - 22 * s, c.y + 8 * s); ctx.lineTo(c.x - 9 * s, c.y - 38 * s);
      ctx.lineTo(c.x + 6 * s, c.y - 48 * s); ctx.lineTo(c.x + 20 * s, c.y + 8 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#98a8bc';
      ctx.beginPath();
      ctx.moveTo(c.x + 6 * s, c.y - 48 * s); ctx.lineTo(c.x + 20 * s, c.y + 8 * s); ctx.lineTo(c.x + 2 * s, c.y + 8 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8f4f8'; // gull cap
      ctx.beginPath(); ctx.ellipse(c.x + 4 * s, c.y - 49 * s, 9 * s, 3.4 * s, 0, 0, 7); ctx.fill();
    } else if (ch === ',') { // shells + pebbles
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i ? 'rgba(190,150,90,0.7)' : 'rgba(255,250,235,0.9)';
        ctx.beginPath();
        ctx.ellipse(c.x + (rnd(i) - 0.5) * this.tw * 0.55, c.y + (rnd(i + 6) - 0.5) * this.th * 0.5, 3.4 * s, 2.2 * s, rnd(i) * 3, 0, 7);
        ctx.fill();
      }
    }
  }

  drawHighlights(g, ui) {
    const ctx = this.ctx, s = this.s;
    const paint = (tiles, fill, stroke, scale = 0.94) => {
      for (const p of tiles) {
        const c = this.tileCenter(p.x, p.y, terrainAt(g, p.x, p.y).elev);
        ctx.fillStyle = fill; this.diamond(c.x, c.y, scale); ctx.fill();
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2 * s; this.diamond(c.x, c.y, scale); ctx.stroke(); }
      }
    };
    if (ui.threat) paint([...ui.threat].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; }),
      'rgba(255,60,50,0.17)', 'rgba(255,90,70,0.4)', 0.9);
    if (ui.moveTiles) paint([...ui.moveTiles.values()], 'rgba(40,150,255,0.30)', 'rgba(170,230,255,0.9)');
    if (ui.attackTiles) paint(ui.attackTiles, 'rgba(255,70,55,0.34)', 'rgba(255,150,130,0.95)');
    if (ui.abilityTiles) paint(ui.abilityTiles, 'rgba(186,120,255,0.36)', 'rgba(220,180,255,0.95)');
    if (ui.path && ui.path.length > 1) { // dotted route + arrowhead
      ctx.fillStyle = '#fff7d6';
      ui.path.forEach((p, i) => {
        if (!i) return;
        const c = this.tileCenter(p.x, p.y, terrainAt(g, p.x, p.y).elev);
        ctx.beginPath(); ctx.arc(c.x, c.y, (i === ui.path.length - 1 ? 6 : 4) * s, 0, 7); ctx.fill();
      });
    }
    const ring = (p, col, scale = 1) => {
      const c = this.tileCenter(p.x, p.y, terrainAt(g, p.x, p.y).elev);
      ctx.strokeStyle = col; ctx.lineWidth = 3 * s;
      this.diamond(c.x, c.y, scale); ctx.stroke();
    };
    if (ui.hover) ring(ui.hover, 'rgba(255,255,255,0.9)');
    if (ui.cursor) { // keyboard cursor: gold corner brackets
      const c = this.tileCenter(ui.cursor.x, ui.cursor.y, terrainAt(g, ui.cursor.x, ui.cursor.y).elev);
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4 * s; ctx.lineCap = 'round';
      const w2 = this.tw / 2, h2 = this.th / 2;
      for (const [sx, sy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        ctx.beginPath();
        ctx.moveTo(c.x + sx * w2 - (sx ? 0 : 11 * s), c.y + sy * h2 - (sy ? 0 : 5.5 * s));
        ctx.lineTo(c.x + sx * w2, c.y + sy * h2);
        ctx.lineTo(c.x + sx * w2 + (sx ? 0 : 11 * s), c.y + sy * h2 + (sy ? 0 : 5.5 * s));
        ctx.stroke();
      }
    }
    if (ui.selected?.alive) {
      const u = ui.selected;
      const pulse = 0.92 + 0.08 * Math.sin(this.time * 6);
      ring({ x: u.x, y: u.y }, '#ffd166', pulse);
    }
    if (ui.target?.alive) { // rotating reticle over the forecast target
      const u = ui.target, c = this.tileCenter(u.x, u.y, terrainAt(g, u.x, u.y).elev);
      ctx.strokeStyle = '#ff5347'; ctx.lineWidth = 3 * s;
      for (let i = 0; i < 4; i++) {
        const a = this.time * 2.4 + i * Math.PI / 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y - 26 * s, 30 * s, a, a + 0.8); ctx.stroke();
      }
    }
  }

  drawUnit(g, u, ui) {
    const ctx = this.ctx, s = this.s;
    const elev = terrainAt(g, u.x, u.y).elev;
    const base = this.tileCenter(u.x, u.y, elev);
    const px = (u.px ?? base.x), py = (u.py ?? base.y);
    const bob = u.alive ? Math.sin(this.time * 2.6 + u.id * 1.7) * 1.6 * s : 0;
    const scale = (u.boss ? 1.55 : u.kind === 'brute' ? 1.36 : 1.13) * s;
    const alpha = u.deathT > 0 ? Math.max(0, u.deathT) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (u.acted && u.side === 'hero' && g.phase === 'hero') ctx.globalAlpha *= 0.62;

    // Ground ring: team colour, gold when selected.
    ctx.strokeStyle = ui.selected === u ? '#ffd166' : u.side === 'hero' ? '#35c4dc' : '#ff6b5e';
    ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.ellipse(px, py + 2 * s, 24 * scale, 11 * scale, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = u.side === 'hero' ? 'rgba(53,196,220,0.20)' : 'rgba(255,107,94,0.20)';
    ctx.beginPath(); ctx.ellipse(px, py + 2 * s, 24 * scale, 11 * scale, 0, 0, 7); ctx.fill();
    // Shadow
    ctx.fillStyle = 'rgba(3,30,40,0.35)';
    ctx.beginPath(); ctx.ellipse(px + 4 * scale, py + 3 * s, 17 * scale, 7 * scale, 0, 0, 7); ctx.fill();

    const gy = py + bob; // feet line (bobbing)
    const lean = u.lunge ? Math.sin(Math.min(1, u.lunge) * Math.PI) * 12 * scale * (u.lungeDir || 1) : 0;
    ctx.translate(px + lean, gy);
    ctx.scale(scale, scale);
    if (u.flash > 0) { ctx.shadowColor = '#fff'; ctx.shadowBlur = 22; }

    const body = u.flash > 0 ? '#ffffff' : u.color;
    const cape = u.flash > 0 ? '#ffffff' : u.cape;
    // Cape flowing behind.
    ctx.fillStyle = cape;
    ctx.beginPath();
    ctx.moveTo(-7, -34); ctx.quadraticCurveTo(-19, -14, -14 + Math.sin(this.time * 3 + u.id) * 2.4, 1);
    ctx.lineTo(3, 1); ctx.quadraticCurveTo(-2, -18, 4, -34);
    ctx.closePath(); ctx.fill();
    // Wings (gullwing / shade flourish).
    if (u.kind === 'wing' || u.kind === 'dagger') {
      const flap = Math.sin(this.time * 6 + u.id) * 7;
      ctx.fillStyle = u.kind === 'wing' ? '#eef6f8' : 'rgba(244,143,177,0.55)';
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 4, -30);
        ctx.quadraticCurveTo(dir * 30, -44 - flap, dir * 38, -26 - flap);
        ctx.quadraticCurveTo(dir * 22, -24, dir * 6, -18);
        ctx.closePath(); ctx.fill();
      }
    }
    // Robe / torso: a tapered silhouette, wider for the brute and king.
    const wide = u.kind === 'brute' ? 15 : u.boss ? 13 : 10.5;
    const grad = ctx.createLinearGradient(0, -40, 0, 0);
    grad.addColorStop(0, body); grad.addColorStop(1, cape);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-wide * 0.62, -36);
    ctx.quadraticCurveTo(-wide, -12, -wide * 0.88, 0);
    ctx.lineTo(wide * 0.88, 0);
    ctx.quadraticCurveTo(wide, -12, wide * 0.62, -36);
    ctx.quadraticCurveTo(0, -41, -wide * 0.62, -36);
    ctx.closePath(); ctx.fill();
    // Belt + chest emblem.
    ctx.fillStyle = 'rgba(255,209,102,0.95)';
    ctx.fillRect(-wide * 0.8, -17, wide * 1.6, 3);
    ctx.font = '11px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(u.side === 'hero' ? '◈' : '☠', 0, -27);
    // Head.
    ctx.fillStyle = u.side === 'hero' ? '#f2c79b' : '#b8c9b8';
    ctx.beginPath(); ctx.arc(0, -44, 8.6, 0, 7); ctx.fill();
    // Eyes (angry for foes).
    ctx.fillStyle = '#17323b';
    ctx.beginPath(); ctx.arc(-3, -44, 1.25, 0, 7); ctx.arc(3, -44, 1.25, 0, 7); ctx.fill();
    if (u.side === 'foe') {
      ctx.strokeStyle = '#17323b'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-5.4, -48); ctx.lineTo(-1.4, -46.2); ctx.moveTo(5.4, -48); ctx.lineTo(1.4, -46.2); ctx.stroke();
    }
    this.drawHeadgear(u, body, cape);
    this.drawWeapon(u, body);
    ctx.restore();

    if (!u.alive) return;
    // HP bar + name plate.
    const bw = 46 * s, bx = px - bw / 2, by = py - 66 * scale + bob;
    ctx.fillStyle = 'rgba(4,26,36,0.78)';
    roundRect(ctx, bx - 3 * s, by - 15 * s, bw + 6 * s, 24 * s, 6 * s); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${11.5 * s}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(u.name, px, by - 7.5 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, bx, by, bw, 6.5 * s, 3 * s); ctx.fill();
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#2ee6a8' : frac > 0.25 ? '#ffd166' : '#ff5347';
    if (frac > 0) { roundRect(ctx, bx, by, bw * frac, 6.5 * s, 3 * s); ctx.fill(); }
    if (u.shield > 0) {
      ctx.fillStyle = '#7fd8ff';
      roundRect(ctx, bx, by - 3.4 * s, bw * Math.min(1, u.shield / u.maxHp), 2.6 * s, 1.3 * s); ctx.fill();
    }
    // Class badge + status pips.
    ctx.fillStyle = u.side === 'hero' ? '#0e6e8c' : '#93332b';
    ctx.beginPath(); ctx.arc(bx - 9 * s, by - 3 * s, 9.5 * s, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.6 * s; ctx.stroke();
    ctx.font = `${11 * s}px sans-serif`;
    ctx.fillText(u.icon, bx - 9 * s, by - 2.4 * s);
    const pips = [u.stun > 0 && '💫', u.burn > 0 && '🔥', u.cd === 0 && u.ability && '✦'].filter(Boolean);
    ctx.font = `${12 * s}px sans-serif`; ctx.textAlign = 'left';
    pips.forEach((p, i) => ctx.fillText(p, bx + bw + 5 * s, by - 8 * s + i * 13 * s));
  }

  drawHeadgear(u, body, cape) {
    const ctx = this.ctx;
    ctx.fillStyle = cape;
    if (u.kind === 'staff' || u.kind === 'hex' || u.kind === 'dagger') { // pointed hood/hat
      ctx.beginPath();
      ctx.moveTo(-10, -46); ctx.quadraticCurveTo(-2, -70, 9, -62);
      ctx.quadraticCurveTo(6, -54, 10, -46); ctx.quadraticCurveTo(0, -51, -10, -46);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(9, -62, 2.6, 0, 7); ctx.fill();
    } else if (u.kind === 'bow') { // hood + feather
      ctx.beginPath(); ctx.arc(0, -46, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      ctx.strokeStyle = '#7ed957'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(6, -53); ctx.quadraticCurveTo(14, -62, 17, -58); ctx.stroke();
    } else if (u.boss) { // the drowned crown
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(-10, -50); ctx.lineTo(-10, -60); ctx.lineTo(-5, -53); ctx.lineTo(0, -64);
      ctx.lineTo(5, -53); ctx.lineTo(10, -60); ctx.lineTo(10, -50);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#35c4dc';
      ctx.beginPath(); ctx.arc(0, -53, 2.6, 0, 7); ctx.fill();
      // Kelp beard.
      ctx.strokeStyle = '#2c7a5b'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      for (const dx of [-6, -2, 2, 6]) {
        ctx.beginPath(); ctx.moveTo(dx, -38);
        ctx.quadraticCurveTo(dx + 3, -28, dx - 1, -19); ctx.stroke();
      }
    } else if (u.kind === 'brute') { // coral antlers
      ctx.strokeStyle = '#ff8fa3'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 6, -50); ctx.lineTo(dir * 15, -62);
        ctx.moveTo(dir * 11, -56); ctx.lineTo(dir * 19, -58);
        ctx.stroke();
      }
    } else if (u.kind === 'wing') { // crest
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(-3, -51); ctx.quadraticCurveTo(2, -64, 10, -58); ctx.quadraticCurveTo(4, -54, 5, -50);
      ctx.closePath(); ctx.fill();
    } else { // circlet / helm band
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-9, -52, 18, 3.6);
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.arc(0, -47, 9.4, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(0, -50.4, 2.4, 0, 7); ctx.fill();
    }
  }

  drawWeapon(u, body) {
    const ctx = this.ctx;
    const swing = u.lunge ? Math.sin(Math.min(1, u.lunge) * Math.PI) * 0.9 : 0;
    ctx.save();
    ctx.translate(11, -28); ctx.rotate(-0.25 - swing);
    ctx.lineCap = 'round';
    switch (u.kind) {
      case 'sword': case 'dagger': {
        const len = u.kind === 'sword' ? 30 : 19;
        ctx.strokeStyle = '#dfe9ee'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(7, -len); ctx.stroke();
        ctx.strokeStyle = '#8a6a2f'; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(5, 3); ctx.stroke();
        ctx.fillStyle = '#35c4dc';
        ctx.beginPath(); ctx.arc(0, 2, 2.6, 0, 7); ctx.fill();
        break;
      }
      case 'axe':
        ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(4, -24); ctx.stroke();
        ctx.fillStyle = '#cfd8dc';
        ctx.beginPath();
        ctx.moveTo(4, -26); ctx.quadraticCurveTo(20, -24, 18, -10); ctx.quadraticCurveTo(10, -14, 4, -13);
        ctx.closePath(); ctx.fill();
        break;
      case 'staff': case 'hex': case 'mace': case 'trident': {
        ctx.strokeStyle = '#6d4c2f'; ctx.lineWidth = 3.8;
        ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(3, -30); ctx.stroke();
        if (u.kind === 'trident') {
          ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
          for (const dx of [-6, 0, 6]) {
            ctx.beginPath(); ctx.moveTo(3 + dx, -28); ctx.lineTo(3 + dx, -42); ctx.stroke();
          }
          ctx.beginPath(); ctx.moveTo(-3, -28); ctx.lineTo(9, -28); ctx.stroke();
        } else {
          const orb = u.kind === 'staff' ? '#c9a7ff' : u.kind === 'hex' ? '#8be04e' : '#ffe29a';
          const glow = ctx.createRadialGradient(3, -36, 1, 3, -36, 15);
          glow.addColorStop(0, orb); glow.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(3, -36, 15, 0, 7); ctx.fill();
          ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(3, -36, 5.4, 0, 7); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(1.4, -38, 1.8, 0, 7); ctx.fill();
        }
        break;
      }
      case 'bow':
        ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 3.8;
        ctx.beginPath(); ctx.arc(2, -14, 19, -1.25, 1.25); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.4;
        const ex = 2 + Math.cos(1.25) * 19, ey = -14 + Math.sin(1.25) * 19;
        ctx.beginPath(); ctx.moveTo(ex, -14 - (ey + 14)); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.strokeStyle = '#dfe9ee'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(ex - 4, -14); ctx.lineTo(ex + 15, -14); ctx.stroke();
        break;
      case 'shield': {
        ctx.fillStyle = '#c96f2e';
        ctx.beginPath();
        ctx.moveTo(-4, -34); ctx.lineTo(16, -34); ctx.lineTo(16, -14);
        ctx.quadraticCurveTo(16, -2, 6, 3); ctx.quadraticCurveTo(-4, -2, -4, -14);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6; ctx.stroke();
        ctx.fillStyle = '#ffd166'; ctx.font = '15px Georgia, serif'; ctx.textAlign = 'center';
        ctx.fillText('◈', 6, -17);
        break;
      }
      case 'brute': // crab claws
        ctx.fillStyle = '#ff7a66';
        for (const dir of [-1, 1]) {
          ctx.beginPath(); ctx.ellipse(dir * 17, -20, 9, 7, dir * 0.5, 0, 7); ctx.fill();
          ctx.fillStyle = '#ffb199';
          ctx.beginPath(); ctx.ellipse(dir * 21, -25, 5.4, 4, dir * 0.7, 0, 7); ctx.fill();
          ctx.fillStyle = '#ff7a66';
        }
        break;
      case 'wing': // talon spear
        ctx.strokeStyle = '#8a6a2f'; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(9, -30); ctx.stroke();
        ctx.fillStyle = '#dfe9ee';
        ctx.beginPath(); ctx.moveTo(9, -38); ctx.lineTo(13, -27); ctx.lineTo(5, -27); ctx.closePath(); ctx.fill();
        break;
      case 'king': // barnacled greatsword
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 5.4;
        ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(10, -38); ctx.stroke();
        ctx.strokeStyle = '#8a6a2f'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(-6, -5); ctx.lineTo(7, 5); ctx.stroke();
        ctx.fillStyle = '#35c4dc';
        ctx.beginPath(); ctx.arc(0, 4, 3.4, 0, 7); ctx.fill();
        break;
    }
    ctx.restore();
  }

  drawFx(fx) {
    const ctx = this.ctx, s = this.s;
    for (const p of fx.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * s, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const a of fx.arcs) { // lightning: jagged polyline with glow
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - a.t / a.life);
      ctx.strokeStyle = a.color; ctx.lineWidth = 5.2 * s; ctx.lineCap = 'round';
      ctx.shadowColor = a.color; ctx.shadowBlur = 16 * s;
      ctx.beginPath();
      const segs = 7;
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const x = a.x1 + (a.x2 - a.x1) * f + (i && i < segs ? (hash(i, a.seed) - 0.5) * 34 * s : 0);
        const y = a.y1 + (a.y2 - a.y1) * f - Math.sin(f * Math.PI) * 26 * s + (i && i < segs ? (hash(a.seed, i) - 0.5) * 22 * s : 0);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
    for (const r of fx.rings) {
      const f = r.t / r.life;
      ctx.globalAlpha = Math.max(0, 1 - f);
      ctx.strokeStyle = r.color; ctx.lineWidth = 4 * s;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, (14 + f * 66) * s, (7 + f * 33) * s, 0, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const pr of fx.projectiles) {
      ctx.fillStyle = pr.color;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, 4.6 * s, 0, 7); ctx.fill();
      ctx.strokeStyle = pr.color; ctx.lineWidth = 2.6 * s; ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.moveTo(pr.x - pr.vx * 0.045, pr.y - pr.vy * 0.045); ctx.lineTo(pr.x, pr.y); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const f of fx.floaters) {
      const a = Math.max(0, 1 - f.t / f.life);
      ctx.globalAlpha = a;
      ctx.font = `800 ${f.size * s}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.4 * s; ctx.strokeStyle = 'rgba(4,26,36,0.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
