// Tideborne — all of the game's content tables: terrain, classes, maps.
// Original world: the tide-isles of Vesskar, where a drowned king has raised
// his court from the sea floor and the last tidewardens hold the causeways.

export const W = 12, H = 9;

// Terrain legend. elev = height levels (high ground: +hit, +damage, +range
// for bows). cover = hit penalty for anyone shooting into it. cost = move
// points to enter (99 = impassable). heal/hurt apply at the start of a turn.
export const TERRAIN = {
  '.': { name: 'Causeway grass', cost: 1, elev: 0, cover: 0 },
  ',': { name: 'Pale sand',      cost: 1, elev: 0, cover: 0 },
  'f': { name: 'Mangrove',       cost: 2, elev: 0, cover: 22 },
  'h': { name: 'Dune crest',     cost: 1, elev: 1, cover: 0 },
  '^': { name: 'Beacon spire',   cost: 2, elev: 2, cover: 10 },
  '~': { name: 'Shallows',       cost: 2, elev: 0, cover: 0, exposed: true },
  'r': { name: 'Coral reef',     cost: 2, elev: 0, cover: 22 },
  'b': { name: 'Stone bridge',   cost: 1, elev: 1, cover: 0 },
  's': { name: 'Tide shrine',    cost: 1, elev: 1, cover: 0, heal: 6 },
  'x': { name: 'Whirlpool',      cost: 2, elev: 0, cover: 0, hurt: 5 },
  '#': { name: 'Sea stack',      cost: 99, elev: 2, cover: 0 },
  'o': { name: 'Crown dais',     cost: 1, elev: 1, cover: 0 },
};

// kind drives the silhouette the renderer draws; icon is the HUD glyph.
export const CLASSES = {
  tideblade: { name: 'Tideblade', icon: '⚔', kind: 'sword', hp: 36, atk: 12, def: 4, move: 5, range: [1, 1], crit: 12,
    ability: { id: 'maelstrom', name: 'Maelstrom', cd: 3, desc: 'Spin: hit every adjacent foe for 8, ignoring cover.' } },
  stormcaller: { name: 'Stormcaller', icon: '⚡', kind: 'staff', hp: 27, atk: 13, def: 2, move: 4, range: [2, 3], crit: 10,
    ability: { id: 'chain', name: 'Chain Lightning', cd: 3, desc: 'Zap a foe for 9; lightning arcs to 2 nearby foes for 6 and 4.' } },
  longbow: { name: 'Longbow', icon: '🏹', kind: 'bow', hp: 29, atk: 11, def: 2, move: 5, range: [2, 4], crit: 16,
    ability: { id: 'rain', name: 'Arrow Rain', cd: 3, desc: 'Rain arrows on a 3×3 patch: 7 damage to every foe inside.' } },
  warden: { name: 'Tide Warden', icon: '✚', kind: 'mace', hp: 32, atk: 9, def: 4, move: 4, range: [1, 1], crit: 6, healer: true,
    ability: { id: 'mend', name: 'Mending Tide', cd: 2, desc: 'Heal an ally in range 3 for 14 and give them a 6-point shield.' } },
  bulwark: { name: 'Bulwark', icon: '🛡', kind: 'shield', hp: 46, atk: 10, def: 7, move: 4, range: [1, 1], crit: 5,
    ability: { id: 'slam', name: 'Shield Slam', cd: 3, desc: 'Slam an adjacent foe for 6 and stun them for a turn.' } },
  shade: { name: 'Shade', icon: '🗡', kind: 'dagger', hp: 28, atk: 12, def: 2, move: 6, range: [1, 1], crit: 26,
    ability: { id: 'vanish', name: 'Vanishing Strike', cd: 3, desc: 'Blink behind a foe within 4 and strike: always crits.' } },

  raider:  { name: 'Brine Raider', icon: '🪓', kind: 'axe', hp: 30, atk: 11, def: 3, move: 5, range: [1, 1], crit: 10 },
  brute:   { name: 'Coral Brute', icon: '🦀', kind: 'brute', hp: 48, atk: 13, def: 5, move: 3, range: [1, 1], crit: 5 },
  hexer:   { name: 'Eel Hexer', icon: '🐍', kind: 'hex', hp: 25, atk: 12, def: 2, move: 4, range: [2, 3], crit: 10,
    ability: { id: 'hexbolt', name: 'Hexbolt', cd: 3, desc: 'Burning bolt: 7 damage and the target burns.' } },
  gullwing:{ name: 'Gullwing', icon: '🪽', kind: 'wing', hp: 26, atk: 10, def: 2, move: 6, range: [1, 1], crit: 18, flies: true },
  acolyte: { name: 'Abyss Acolyte', icon: '🔱', kind: 'trident', hp: 28, atk: 11, def: 3, move: 4, range: [1, 2], crit: 8, healer: true,
    ability: { id: 'darkmend', name: 'Dark Mend', cd: 2, desc: 'Heal an ally for 12.' } },
  king:    { name: 'The Drowned King', icon: '👑', kind: 'king', hp: 70, atk: 14, def: 6, move: 4, range: [1, 2], crit: 14, boss: true,
    ability: { id: 'tidalwave', name: 'Tidal Wave', cd: 3, desc: 'A wave hits every hero within 2 for 9 and pushes them back.' } },
};

export const HEROES = [
  { cls: 'tideblade', name: 'Kael', color: '#2fb7c9', cape: '#0e6e8c' },
  { cls: 'stormcaller', name: 'Mira', color: '#b388ff', cape: '#5e35b1' },
  { cls: 'longbow', name: 'Fen', color: '#7ed957', cape: '#2e7d32' },
  { cls: 'warden', name: 'Sova', color: '#ffd166', cape: '#b97c12' },
  { cls: 'bulwark', name: 'Bram', color: '#ff9f68', cape: '#a64b12' },
  { cls: 'shade', name: 'Nyx', color: '#f48fb1', cape: '#6a1b4d' },
];

const E = (cls, name, x, y) => ({ cls, name, x, y });

export const MAPS = [
  {
    id: 'causeway', title: 'The Sunken Causeway', objective: 'rout', par: 7,
    brief: 'Rout the brine host before the tide takes the causeway.',
    rows: [
      '~~,,..ff..~~',
      '~,,,hh..f.r~',
      ',,.h.h..##.~',
      '..f..bb...r.',
      '.f...bb.x...',
      '..s..bb..f..',
      ',,.h....##.~',
      '~,,,hh..f.r~',
      '~~,,..ff..~~',
    ],
    heroes: [[1, 4], [1, 3], [0, 5], [1, 5], [2, 4], [0, 3]],
    foes: [E('raider', 'Skarn', 8, 3), E('raider', 'Vetch', 8, 5), E('hexer', 'Morra', 10, 4),
           E('gullwing', 'Pell', 9, 1), E('brute', 'Old Coral', 9, 4), E('acolyte', 'Sister Brine', 11, 4)],
  },
  {
    id: 'beacon', title: 'Beacon of the Last Light', objective: 'seize', par: 8,
    brief: 'Seize the beacon shrine (✦) — any hero ending a turn on it wins.',
    rows: [
      '~~~..^^..~~~',
      '~..f.hs h.f~'.replace(' ', '.'),
      ',,..h....,..',
      '.f..~~rr..f.',
      '..h.~~~~.h..',
      '.f..rr~~..f.',
      ',,..h....,..',
      '~..f.h..h.f~',
      '~~~,,....~~~',
    ],
    heroes: [[5, 8], [4, 8], [6, 8], [5, 7], [4, 7], [6, 7]],
    foes: [E('raider', 'Skarn', 3, 3), E('raider', 'Vetch', 8, 3), E('hexer', 'Morra', 5, 2),
           E('gullwing', 'Pell', 2, 1), E('gullwing', 'Wren', 9, 1), E('brute', 'Old Coral', 6, 1),
           E('acolyte', 'Sister Brine', 4, 1)],
  },
  {
    id: 'reef', title: 'Hold the Reef Gate', objective: 'survive', par: 6, surviveTurns: 6,
    brief: 'Hold the reef gate for 6 turns. Reinforcements ride the tide!',
    rows: [
      '~~rr..ff..~~',
      '~r...hh...r~',
      ',,.f....f.,,',
      '.h..x##x..h.',
      '..s..bb..s..',
      '.h..x##x..h.',
      ',,.f....f.,,',
      '~r...hh...r~',
      '~~rr..ff..~~',
    ],
    heroes: [[4, 4], [4, 3], [3, 4], [4, 5], [5, 4], [3, 5]],
    foes: [E('raider', 'Skarn', 10, 3), E('raider', 'Vetch', 10, 5), E('hexer', 'Morra', 11, 4),
           E('gullwing', 'Pell', 9, 1), E('brute', 'Old Coral', 10, 4)],
    waves: [
      { turn: 3, foes: [E('raider', 'Tideborn', 11, 2), E('gullwing', 'Squall', 11, 6), E('hexer', 'Nixie', 11, 4)] },
      { turn: 5, foes: [E('brute', 'Reefback', 11, 4), E('raider', 'Undertow', 11, 3), E('acolyte', 'Sister Brine', 11, 5)] },
    ],
  },
  {
    id: 'throne', title: 'Throne of the Drowned King', objective: 'boss', par: 10,
    brief: 'Slay the Drowned King on his crown dais. Mind the tidal wave.',
    rows: [
      '~~..f..f..~~',
      '~,,.h^^h.,,~',
      ',,..hooh...~'.slice(0, 12),
      '.f..x..x..f.',
      '..h..bb..h..',
      '.f..x..x..f.',
      ',,..h..h..,~',
      '~,,.f..f.,,~',
      '~~,,....,,~~',
    ],
    heroes: [[5, 8], [4, 8], [6, 8], [5, 7], [4, 7], [6, 7]],
    foes: [E('king', 'The Drowned King', 5, 2), E('brute', 'Old Coral', 4, 3), E('brute', 'Reefback', 7, 3),
           E('hexer', 'Morra', 3, 1), E('hexer', 'Nixie', 8, 1), E('acolyte', 'Sister Brine', 6, 1),
           E('gullwing', 'Pell', 2, 4), E('gullwing', 'Squall', 9, 4)],
  },
];
