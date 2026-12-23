/* =====================================================================
   NEON SWARM: OUTPOST
   Roguelite de survie en arène - Canvas 2D + Web Audio, sans dépendance.

   Sommaire
     1. Constantes et données      7. Audio
     2. Utilitaires                8. Entrées et interface
     3. Sauvegarde                 9. Partie : logique
     4. Vue et cache de sprites   10. Boss OMEGA CORE
     5. Texte, panneaux, icônes   11. Rendu du monde et HUD
     6. Vaisseaux et ennemis      12. Écrans et boucle principale
   ===================================================================== */
'use strict';
(() => {

/* ============================ 1. DONNÉES ============================ */
const TAU = Math.PI * 2;
const REF_W = 1344, REF_H = 756;          // résolution de référence des maquettes
const RUN_TIME = 720;                     // 12:00
const WAVES = 10, WAVE_TIME = RUN_TIME / WAVES;
const REROLL_COST = 100;
const VICTORY_BONUS = 1500, BOSS_BONUS = 250;
const XP_STEP = 14, XP_CURVE = 0.5;
const SURGE_HP = 1.25, SURGE_RATE = 0.45, SURGE_DMG = 0.8;
const GEM_RECALL = 10;                    // secondes avant le retour automatique d'une gemme
const MAX_ENEMIES = 240, MAX_GEMS = 320, MAX_PARTICLES = 520;

const C = {
  bg: '#0a0e17', cyan: '#00f3ff', ice: '#8ff4ff', gold: '#ffd700', amber: '#ffb52e',
  magenta: '#ff0055', emerald: '#00ff88', red: '#ff4a52', orange: '#ff9d3c',
  violet: '#a970ff', pink: '#ff4fc3', blue: '#4db8ff', white: '#f2fbff', dim: '#7fa3b5'
};

const SHIPS = [
  { id: 'viper', name: 'VIPER', model: 'VIPER MK-I', role: 'INTERCEPTEUR RAPIDE', color: '#35c9ff', glow: C.cyan,
    cost: 0, hp: 350, dmg: 20, speed: 1.25, speedLabel: 'MAX', bars: [10, 6, 4], cooldown: 0.27, guns: 1,
    weapon: 'HYPER-LASER MK.I', perk: 'Vitesse +25% | Dash temporel [ESPACE]' },
  { id: 'falcon', name: 'FALCON', model: 'FALCON MK-II', role: 'CHASSEUR POLYVALENT', color: '#2fe08c', glow: C.emerald,
    cost: 2500, hp: 450, dmg: 28, speed: 1.15, speedLabel: '+15%', bars: [8, 7, 6], cooldown: 0.5, guns: 2,
    weapon: 'DOUBLE LASER', perk: 'Tir en éventail | Double laser' },
  { id: 'titan', name: 'TITAN', model: 'TITAN MK-III', role: 'DREADNOUGHT BLINDÉ', color: '#ffb02e', glow: '#ff9d00',
    cost: 6000, hp: 650, dmg: 42, speed: 0.9, speedLabel: '-10%', bars: [4, 9, 9], cooldown: 0.74, guns: 2,
    weapon: 'CANONS PLASMA', perk: 'Bouclier lourd (15 s) | Canons plasma' }
];

const META = [
  { id: 'dmg',    name: 'DÉGÂTS (+10%)',   icon: 'damage',    color: '#ff5a52', max: 10, base: 300 },
  { id: 'hp',     name: 'PV MAX (+15)',    icon: 'shield',    color: '#4db8ff', max: 10, base: 300 },
  { id: 'xp',     name: 'GAIN XP (+12%)',  icon: 'dna',       color: '#a970ff', max: 10, base: 733 },
  { id: 'magnet', name: 'AIMANT (+15%)',   icon: 'magnet',    color: '#ffc040', max: 10, base: 300 },
  { id: 'speed',  name: 'VITESSE (+8%)',   icon: 'rocket',    color: '#3fe07c', max: 10, base: 280 },
  { id: 'drone',  name: 'DRONE DE DÉPART', icon: 'satellite', color: '#a970ff', max: 5,  base: 1750 }
];

const RARITY = {
  common: { name: 'COMMUN', color: '#4db8ff', weight: 10 },
  rare:   { name: 'RARE',   color: '#ffc83d', weight: 7 },
  epic:   { name: 'ÉPIQUE', color: '#b45cff', weight: 5 }
};

// Pool des 8 cartes. bonus(n) décrit le passage au niveau n.
const CARDS = [
  { id: 'double', name: 'CANON DOUBLE', rarity: 'common', icon: 'guns', max: 5,
    desc: 'AJOUTE UN CANON QUI TIRE SIMULTANÉMENT', bonus: () => '+1 PROJECTILE | -10% RECHARGE' },
  { id: 'drones', name: 'DRONES ORBITAUX', rarity: 'rare', icon: 'satellite', max: 5,
    desc: 'DES DRONES EN ORBITE PERCUTENT LES ENNEMIS PROCHES',
    bonus: n => `+${n === 1 ? 2 : 1} DRONE${n === 1 ? 'S' : ''} | ${droneDamage(n)} DÉGÂTS | ROTATION +15%` },
  { id: 'magnet', name: 'CHAMP MAGNÉTIQUE', rarity: 'common', icon: 'magnet', max: 5,
    desc: 'ATTIRE LES GEMMES ET LES CRÉDITS DE PLUS LOIN', bonus: () => '+35% PORTÉE | +5% GAIN XP' },
  { id: 'rate', name: 'CADENCE DE TIR', rarity: 'common', icon: 'rate', max: 6,
    desc: 'SURCHAUFFE LES CANONS POUR TIRER PLUS VITE', bonus: () => '+15% CADENCE' },
  { id: 'speed', name: 'PROPULSEURS', rarity: 'common', icon: 'rocket', max: 5,
    desc: 'AUGMENTE LA VITESSE DE DÉPLACEMENT DU VAISSEAU', bonus: () => '+8% VITESSE' },
  { id: 'aura', name: 'AURA ÉLECTRIQUE', rarity: 'epic', icon: 'aura', max: 5,
    desc: 'UN CHAMP PULSANT FOUDROIE LES ENNEMIS PROCHES',
    bonus: n => `${auraRadius(n)}px RAYON | ${auraDps(n)} DPS | ${auraStun(n)}% ÉTOURDIR` },
  { id: 'pierce', name: 'PERÇAGE', rarity: 'rare', icon: 'pierce', max: 4,
    desc: 'LES PROJECTILES TRAVERSENT LES ENNEMIS', bonus: () => '+1 ENNEMI TRAVERSÉ | +10% DÉGÂTS' },
  { id: 'repair', name: 'RÉPARATION DE COQUE', rarity: 'common', icon: 'repair', max: Infinity,
    desc: 'DES NANOBOTS RESTAURENT LA COQUE DU VAISSEAU', bonus: () => '+30% PV' }
];
const OVERLOAD = 'SURCHARGE : +6% DÉGÂTS GLOBAUX';

const droneDamage = n => 35 + (n - 1) * 14;
const auraRadius = n => 130 + n * 20;
const auraDps = n => 18 + (n - 1) * 16;
const auraStun = n => Math.min(80, 30 + n * 10);

const ENEMIES = {
  hunter:    { name: 'CHASSEUR',  sub: 'TRIANGLE • RAPIDE', color: C.red, hp: 45, speed: 172, r: 17, dmg: 15, xp: 2, coin: 0.08, coinVal: 6,
               speedLabel: 'TRÈS ÉLEVÉE', danger: 2, text: ['Fonce directement sur le joueur.', 'Attaque en formation serrée.'] },
  swarm:     { name: 'ESSAIM',    sub: 'LOSANGE • NOMBREUX', color: C.orange, hp: 15, speed: 128, r: 11, dmg: 8, xp: 1, coin: 0.03, coinVal: 4,
               speedLabel: 'ÉLEVÉE', danger: 1, text: ['Apparaît en vagues massives.', 'Très faible santé individuelle.'] },
  tank:      { name: 'TANK',      sub: 'HEXAGONE • BLINDÉ', color: C.violet, hp: 380, speed: 58, r: 32, dmg: 30, xp: 12, coin: 0.5, coinVal: 12,
               speedLabel: 'FAIBLE', danger: 3, text: ["Encaisse les tirs. Explose en petits", "éclats d'énergie à la mort."] },
  artillery: { name: 'ARTILLEUR', sub: 'ÉTOILE • TIREUR À DISTANCE', color: C.pink, hp: 90, speed: 92, r: 22, dmg: 16, xp: 5, coin: 0.25, coinVal: 8,
               speedLabel: 'MOYENNE', danger: 4, text: ['Reste à distance et tire des salves', 'de projectiles à plasma.'] }
};

// Fusions : arme au niveau EVO_LEVEL + passif possédé = arme ultime.
const EVO_LEVEL = 5;
const EVOLUTIONS = [
  { weapon: 'double', passive: 'rate', name: 'RAYON PLASMA CONTINU', short: 'RAYON PLASMA', icon: 'plasma', color: '#ff5fd0',
    desc: 'Un faisceau continu transperce tous les ennemis' },
  { weapon: 'drones', passive: 'magnet', name: 'ANNEAU TESLA ÉLECTRIQUE', short: 'ANNEAU TESLA', icon: 'tesla', color: '#5fe8ff',
    desc: 'Les drones tissent un anneau foudroyant qui attire le butin' },
  { weapon: 'aura', passive: 'speed', name: 'TEMPÊTE IONIQUE', short: 'TEMPÊTE', icon: 'storm', color: '#c58bff',
    desc: "L'aura s'étend et la foudre frappe tout l'écran" }
];

// Élites dorés : un toutes les 2 minutes avant le boss.
const ELITE_EVERY = 120;
const ELITES = [
  { type: 'hunter',    name: 'CHASSEUR ALPHA',  hp: 5000 },
  { type: 'swarm',     name: "REINE DE L'ESSAIM", hp: 16000 },
  { type: 'artillery', name: 'ARTILLEUR PRIME', hp: 20000 },
  { type: 'tank',      name: 'COLOSSE DORÉ',    hp: 40000 },
  { type: 'hunter',    name: 'CHASSEUR OMÉGA',  hp: 65000 }
];

// Balises de piratage
const HACK_TIME = 12, HACK_RADIUS = 150, BUFF_TIME = 20, BEACON_LIFE = 50;
const BUFFS = {
  rate:   { name: 'CADENCE x2',      icon: 'rate',   color: '#4db8ff' },
  magnet: { name: 'AIMANT GLOBAL',   icon: 'magnet', color: '#ffc83d' },
  power:  { name: 'DÉGÂTS +75%',     icon: 'damage', color: '#ff5a52' },
  stasis: { name: 'STASE ENNEMIE',   icon: 'clock',  color: '#a970ff' }
};

const OVERDRIVE = 1.4;                    // résistance et vitesse des ennemis en mode Overdrive

// Défis : value() lit les statistiques cumulées de la sauvegarde.
const CHALLENGES = [
  { id: 'blood',    icon: 'target',    color: '#ff5a52', name: 'PREMIER SANG',        desc: 'Éliminer 500 ennemis au total',       goal: 500,   reward: 300,  value: () => save.stats.kills },
  { id: 'slayer',   icon: 'skull',     color: '#ff5a52', name: 'EXTERMINATEUR',       desc: 'Éliminer 20 000 ennemis au total',    goal: 20000, reward: 1500, value: () => save.stats.kills },
  { id: 'survivor', icon: 'clock',     color: '#4db8ff', name: 'SURVIVANT',           desc: 'Survivre 6 minutes en une mission',   goal: 360,   reward: 400,  value: () => save.stats.bestTime, time: true },
  { id: 'veteran',  icon: 'badge',     color: '#a970ff', name: 'VÉTÉRAN',             desc: 'Atteindre le niveau 30',              goal: 30,    reward: 600,  value: () => save.stats.bestLevel },
  { id: 'elite',    icon: 'chest',     color: '#ffc83d', name: "CHASSEUR D'ÉLITES",   desc: 'Abattre 10 élites dorés',             goal: 10,    reward: 1000, value: () => save.stats.elites },
  { id: 'hacker',   icon: 'beacon',    color: '#00ff88', name: 'PIRATE DU RÉSEAU',    desc: 'Pirater 10 balises de données',       goal: 10,    reward: 800,  value: () => save.stats.beacons },
  { id: 'fusion',   icon: 'plasma',    color: '#ff5fd0', name: 'ALCHIMISTE',          desc: 'Réussir 3 fusions en une mission',    goal: 3,     reward: 1200, value: () => save.stats.bestFusions },
  { id: 'fleet',    icon: 'rocket',    color: '#3fe07c', name: 'ESCADRON COMPLET',    desc: 'Posséder les 3 vaisseaux',            goal: 3,     reward: 1000, value: () => save.owned.filter(Boolean).length },
  { id: 'core',     icon: 'aura',      color: '#ff5a52', name: 'TUEUR DE DIEUX',      desc: "Détruire l'OMEGA CORE",               goal: 1,     reward: 2000, value: () => save.stats.wins },
  { id: 'overdrive', icon: 'overdrive', color: '#ff0055', name: 'AU-DELÀ DU NÉON',    desc: "Vaincre l'OMEGA CORE en Overdrive",   goal: 1,     reward: 4000, value: () => save.stats.overdriveWins }
];
const isComplete = c => c.value() >= c.goal;
const claimable = () => CHALLENGES.filter(c => isComplete(c) && !save.claimed[c.id]).length;

/* ========================== 2. UTILITAIRES ========================== */
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = list => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const angleDiff = (a, b) => { const d = (b - a) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };
const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');
const fmtTime = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`;
};
const mix = (hexA, hexB, t) => {
  const a = parseInt(hexA.slice(1), 16), b = parseInt(hexB.slice(1), 16);
  const ch = s => Math.round(lerp(a >> s & 255, b >> s & 255, t));
  return '#' + ((1 << 24) + (ch(16) << 16) + (ch(8) << 8) + ch(0)).toString(16).slice(1);
};
// Retire les éléments marqués "dead" sans allouer (l'ordre n'est pas conservé).
function sweep(list) {
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].dead) { list[i] = list[list.length - 1]; list.pop(); }
  }
}
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* =========================== 3. SAUVEGARDE ========================== */
const SAVE_KEY = 'neon-swarm-outpost';
const save = loadSave();

function loadSave() {
  const data = { credits: 0, ship: 0, owned: [true, false, false], meta: {}, muted: false, musicOff: false, sfxOff: false, follow: false, claimed: {},
    stats: { kills: 0, elites: 0, beacons: 0, bestTime: 0, bestLevel: 0, bestFusions: 0, wins: 0, overdriveWins: 0 } };
  META.forEach(m => { data.meta[m.id] = 0; });
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
    if (Number.isFinite(raw.credits)) data.credits = Math.max(0, Math.floor(raw.credits));
    if (Array.isArray(raw.owned)) data.owned = SHIPS.map((s, i) => i === 0 || raw.owned[i] === true);
    if (data.owned[raw.ship]) data.ship = raw.ship;
    META.forEach(m => {
      const level = raw.meta && raw.meta[m.id];
      if (Number.isInteger(level)) data.meta[m.id] = clamp(level, 0, m.max);
    });
    for (const key of Object.keys(data.stats)) {
      const value = raw.stats && raw.stats[key];
      if (Number.isFinite(value) && value > 0) data.stats[key] = value;
    }
    CHALLENGES.forEach(c => { if (raw.claimed && raw.claimed[c.id] === true) data.claimed[c.id] = true; });
    data.muted = raw.muted === true;
    data.musicOff = raw.musicOff === true;
    data.sfxOff = raw.sfxOff === true;
    data.follow = raw.follow === true;
  } catch (err) {
    console.warn('Sauvegarde illisible, nouvelle partie.', err);
  }
  return data;
}
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
  catch (err) { console.warn('Sauvegarde impossible.', err); }
}
const metaCost = m => Math.round(m.base * (save.meta[m.id] + 1) / 50) * 50;

/* ==================== 4. VUE ET CACHE DE SPRITES ==================== */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
// L'unité est le pixel de maquette : la vue couvre toujours au moins 1344 x 756.
// En portrait, la vue ne fait plus que PORTRAIT_W de large et les menus sont réagencés (voir flow).
const PORTRAIT_W = 760;
const view = { w: REF_W, h: REF_H, ox: 0, oy: 0, left: 0, top: 0, css: 1, scale: 1, quality: 1, portrait: false };
const sprites = new Map();

function resize() {
  const box = canvas.getBoundingClientRect();
  const cw = Math.max(1, box.width), ch = Math.max(1, box.height);
  view.left = box.left;
  view.top = box.top;
  view.portrait = cw < ch;
  const dpr = Math.min(window.devicePixelRatio || 1, 2, 2560 / cw) * view.quality;
  view.css = Math.min(cw / (view.portrait ? PORTRAIT_W : REF_W), ch / REF_H);
  view.w = cw / view.css;
  view.h = ch / view.css;
  view.ox = (view.w - REF_W) / 2;
  view.oy = (view.h - REF_H) / 2;
  view.scale = view.css * dpr;
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  sprites.clear();
}

// Le flou néon (shadowBlur) est coûteux : on le pré-calcule une fois par sprite.
function sprite(key, w, h, draw) {
  let s = sprites.get(key);
  if (s) return s;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * view.scale));
  c.height = Math.max(1, Math.ceil(h * view.scale));
  const g = c.getContext('2d');
  g.scale(view.scale, view.scale);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  draw(g);
  s = { c, w: c.width / view.scale, h: c.height / view.scale };
  sprites.set(key, s);
  if (sprites.size > 500) sprites.delete(sprites.keys().next().value);
  return s;
}
// Sprite carré dont l'origine est au centre.
const centered = (key, size, draw) => sprite(key, size, size, g => { g.translate(size / 2, size / 2); draw(g); });
function blit(s, x, y, angle = 0, scale = 1) {
  if (angle === 0 && scale === 1) { ctx.drawImage(s.c, x - s.w / 2, y - s.h / 2, s.w, s.h); return; }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.drawImage(s.c, -s.w / 2, -s.h / 2, s.w, s.h);
  ctx.restore();
}
const glowSprite = color => centered('glow' + color, 128, g => {
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 64);
  grad.addColorStop(0, rgba(color, 0.9));
  grad.addColorStop(0.25, rgba(color, 0.4));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(-64, -64, 128, 128);
});
function glow(x, y, radius, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  blit(glowSprite(color), x, y, 0, radius / 64);
  ctx.globalAlpha = 1;
}

/* =================== 5. TEXTE, PANNEAUX ET ICÔNES =================== */
const FONT = '"Bahnschrift","Rajdhani","Roboto Condensed","Arial Narrow",sans-serif';

function text(g, str, x, y, size, color, o = {}) {
  const weight = o.weight || 600;
  g.font = `${weight} ${size}px ${FONT}`;
  if (o.max) {
    const w = g.measureText(str).width;
    if (w > o.max) g.font = `${weight} ${size * o.max / w}px ${FONT}`;
  }
  g.textAlign = o.align || 'left';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(str, x, y);
}
// Texte lumineux, mis en cache.
function neonText(str, x, y, size, color, o = {}) {
  const glowColor = o.glow || color, w = o.width || 900, h = size * 2.4;
  const s = sprite(`t|${str}|${size}|${color}|${glowColor}|${o.weight}|${o.max}`, w, h, g => {
    const grad = g.createLinearGradient(0, h / 2 - size / 2, 0, h / 2 + size / 2);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, color);
    g.shadowColor = glowColor;
    g.shadowBlur = size * 0.45 * view.scale;
    text(g, str, w / 2, h / 2, size, grad, { align: 'center', weight: o.weight || 700, max: o.max });
    g.shadowBlur = size * 0.15 * view.scale;
    g.fillText(str, w / 2, h / 2);
  });
  blit(s, x, y);
}

// Police d'affichage "tech" vectorielle : traits sur une grille 5 x 7 (chiffres = x puis y).
const GLYPHS = {
  A: '06 01 10 30 41 46|04 44', 'É': '40 00 06 46|03 33|2- 3=', B: '03 33 42 41 30 00 06 36 45 44 33', C: '40 10 01 05 16 46', D: '00 30 41 45 36 06 00',
  E: '40 00 06 46|03 33', F: '40 00 06|03 33', G: '40 10 01 05 16 46 43 23', H: '00 06|40 46|03 43', I: '00 06',
  J: '40 45 36 16 05', K: '00 06|40 03 46', L: '00 06 46', M: '06 00 23 40 46', N: '06 00 46 40',
  O: '10 30 41 45 36 16 05 01 10', P: '06 00 30 41 42 33 03', Q: '10 30 41 45 36 16 05 01 10|34 46',
  R: '06 00 30 41 42 33 03|23 46', S: '40 10 01 02 13 33 44 45 36 06', T: '00 40|20 26', U: '00 05 16 36 45 40',
  V: '00 26 40', W: '00 06 23 46 40', X: '00 46|40 06', Y: '00 23 40|23 26', Z: '00 40 06 46', ':': '01 01|05 05'
};
const glyphWidth = (ch, h) => ch === ' ' ? h * 0.42 : (ch === 'I' || ch === ':' ? 0 : h * 0.8);
function displayWidth(str, h) {
  let w = -h * 0.36;
  for (const ch of str) w += glyphWidth(ch, h) + h * 0.36;
  return w;
}
function displayText(str, x, y, h, color, o = {}) {
  const width = displayWidth(str, h), pad = h, glowColor = o.glow || color;
  const s = sprite(`d|${str}|${h}|${color}|${glowColor}`, width + pad * 2, h + pad * 2, g => {
    const grad = g.createLinearGradient(0, pad, 0, pad + h);
    grad.addColorStop(0, mix(color, '#ffffff', 0.55));
    grad.addColorStop(1, color);
    g.strokeStyle = grad;
    g.lineWidth = h * 0.2;
    g.lineJoin = 'miter';
    g.lineCap = 'square';
    g.shadowColor = glowColor;
    g.shadowBlur = h * 0.5 * view.scale;
    g.beginPath();
    let cx = pad;
    for (const ch of str) {
      for (const stroke of (GLYPHS[ch] || '').split('|')) {
        stroke.split(' ').forEach((p, i) => {
          if (!p) return;
          const row = p[1] === '-' ? -1.3 : p[1] === '=' ? -2 : Number(p[1]);   // '-' et '=' : accents
          const px = cx + p[0] / 4 * h * 0.8, py = pad + row / 6 * h;
          if (i) g.lineTo(px + 0.01, py); else g.moveTo(px, py);
        });
      }
      cx += glyphWidth(ch, h) + h * 0.36;
    }
    g.stroke();
  });
  const left = o.align === 'center' ? x - width / 2 : x;
  ctx.drawImage(s.c, left - pad, y - h / 2 - pad, s.w, s.h);
  return width;
}

function poly(g, pts, fill, stroke, lw = 2, closed = true) {
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) i ? g.lineTo(pts[i], pts[i + 1]) : g.moveTo(pts[0], pts[1]);
  if (closed) g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
function circle(g, x, y, r, fill, stroke, lw = 2) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
function regular(n, r, rot = -Math.PI / 2, inner = 0) {
  const pts = [], count = inner ? n * 2 : n;
  for (let i = 0; i < count; i++) {
    const rad = inner && i % 2 ? inner : r, a = rot + i / count * TAU;
    pts.push(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  return pts;
}
const chamfer = (x, y, w, h, c) => [x + c, y, x + w - c, y, x + w, y + c, x + w, y + h - c, x + w - c, y + h, x + c, y + h, x, y + h - c, x, y + c];

// Panneau néon : fond teinté, liseré fin et équerres lumineuses (option frame).
function paintPanel(g, x, y, w, h, color, o = {}) {
  const cut = o.cut || 10, tint = o.tint === undefined ? 0.16 : o.tint;
  const grad = g.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, mix('#0b1524', color, tint));
  grad.addColorStop(1, mix('#070c15', color, tint * 0.45));
  g.globalAlpha = o.alpha || 0.92;
  poly(g, chamfer(x, y, w, h, cut), grad);
  g.globalAlpha = 1;
  g.shadowColor = color;
  g.shadowBlur = (o.glow === undefined ? 8 : o.glow) * view.scale;
  poly(g, chamfer(x, y, w, h, cut), null, rgba(color, o.line || 0.75), o.lw || 1.6);
  if (o.frame) {
    const e = 5, lx = Math.min(w * 0.24, 90), ly = Math.min(h * 0.22, 70), c = cut + 2;
    const light = mix(color, '#ffffff', 0.25);
    const x0 = x - e, y0 = y - e, x1 = x + w + e, y1 = y + h + e;
    g.shadowBlur = 14 * view.scale;
    poly(g, [x0, y0 + ly, x0, y0 + c, x0 + c, y0, x0 + lx, y0], null, light, 4, false);
    poly(g, [x1 - lx, y0, x1 - c, y0, x1, y0 + c, x1, y0 + ly], null, light, 4, false);
    poly(g, [x1, y1 - ly, x1, y1 - c, x1 - c, y1, x1 - lx, y1], null, light, 4, false);
    poly(g, [x0 + lx, y1, x0 + c, y1, x0, y1 - c, x0, y1 - ly], null, light, 4, false);
  }
  g.shadowBlur = 0;
}
function panel(x, y, w, h, color, o = {}) {
  const pad = 26;
  const s = sprite(`p|${w}|${h}|${color}|${JSON.stringify(o)}`, w + pad * 2, h + pad * 2, g => paintPanel(g, pad, pad, w, h, color, o));
  ctx.drawImage(s.c, x - pad, y - pad, s.w, s.h);
}
// Hachures diagonales décoratives.
function hatch(g, x, y, count, color, dir = 1, h = 8) {
  for (let i = 0; i < count; i++) {
    const px = x + i * 9;
    poly(g, [px + (dir > 0 ? 5 : 0), y, px + (dir > 0 ? 9 : 4), y, px + (dir > 0 ? 4 : 9), y + h, px + (dir > 0 ? 0 : 5), y + h], color);
  }
}
function bar(x, y, w, h, ratio, colorA, colorB) {
  ctx.fillStyle = 'rgba(4,10,18,.85)';
  ctx.fillRect(x, y, w, h);
  const fw = (w - 4) * clamp(ratio, 0, 1);
  if (fw > 0.5) {
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, colorA);
    grad.addColorStop(1, colorB);
    ctx.fillStyle = grad;
    ctx.fillRect(x + 2, y + 2, fw, h - 4);
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.fillRect(x + 2, y + 2, fw, (h - 4) * 0.35);
  }
  ctx.strokeStyle = rgba(colorB, 0.7);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x, y, w, h);
}

// Icônes vectorielles, dessinées dans un repère de -50 à 50.
const ICONS = {
  pistol(g, c) {
    poly(g, [-38, -18, 34, -18, 34, -2, 2, -2, -4, 10, -14, 10, -20, 34, -38, 34, -30, 2, -38, -2], rgba(c, 0.35), c, 3.5);
    poly(g, [-22, -10, 26, -10], null, mix(c, '#ffffff', 0.5), 3, false);
    circle(g, -20, -4, 5, null, c, 3);
  },
  guns(g, c) {
    for (const [x, y] of [[-20, -14], [18, 16]]) {
      g.save(); g.translate(x, y); g.rotate(-0.4); g.scale(0.62, 0.62);
      ICONS.pistol(g, c);
      poly(g, [40, -10, 62, -22, 54, -10, 72, -6, 52, -2, 58, 8], mix(c, '#ffffff', 0.7));
      g.restore();
    }
  },
  damage(g, c) {
    for (const s of [-1, 1]) {
      g.save(); g.scale(s, 1); g.translate(-24, 22); g.rotate(-0.85); g.scale(0.55, 0.55);
      ICONS.pistol(g, c);
      poly(g, [40, -10, 112, -10], null, mix(c, '#ffffff', 0.5), 6, false);
      g.restore();
    }
    poly(g, regular(6, 15, 0, 4).map((v, i) => i % 2 ? v - 16 : v), mix(c, '#ffffff', 0.7));
  },
  shield(g, c) {
    const path = () => { g.beginPath(); g.moveTo(0, -46); g.quadraticCurveTo(20, -32, 40, -32); g.quadraticCurveTo(42, 22, 0, 48); g.quadraticCurveTo(-42, 22, -40, -32); g.quadraticCurveTo(-20, -32, 0, -46); g.closePath(); };
    path(); g.fillStyle = rgba(c, 0.4); g.fill();
    g.save(); g.clip(); g.strokeStyle = rgba(c, 0.6); g.lineWidth = 2; g.beginPath();
    for (let i = -40; i <= 40; i += 16) { g.moveTo(i, -50); g.lineTo(i, 50); g.moveTo(-50, i); g.lineTo(50, i); }
    g.stroke(); g.restore();
    path(); g.strokeStyle = mix(c, '#ffffff', 0.3); g.lineWidth = 5; g.stroke();
  },
  dna(g, c) {
    g.save(); g.rotate(0.6);
    for (const s of [-1, 1]) {
      g.beginPath();
      for (let y = -48; y <= 48; y += 4) g.lineTo(Math.sin(y / 15) * 15 * s - 6, y);
      g.strokeStyle = c; g.lineWidth = 4.5; g.stroke();
    }
    g.beginPath();
    for (let y = -42; y <= 44; y += 9) { const x = Math.sin(y / 15) * 15; g.moveTo(-x - 6, y); g.lineTo(x - 6, y); }
    g.lineWidth = 2.5; g.stroke(); g.restore();
    g.save(); g.translate(22, 24);
    poly(g, regular(6, 25), mix('#1a1030', c, 0.6), mix(c, '#ffffff', 0.4), 3);
    text(g, 'XP', 0, 1, 21, '#fff', { align: 'center', weight: 700 }); g.restore();
  },
  magnet(g, c) {
    g.save(); g.rotate(0.7);
    g.beginPath(); g.moveTo(-24, -32); g.lineTo(-24, 6); g.arc(0, 6, 24, Math.PI, 0, true); g.lineTo(24, -32);
    g.lineCap = 'butt'; g.strokeStyle = c; g.lineWidth = 20; g.stroke();
    g.strokeStyle = mix('#0b1524', c, 0.35); g.lineWidth = 13; g.stroke();
    g.fillStyle = mix(c, '#ffffff', 0.5); g.fillRect(-34, -34, 20, 13); g.fillRect(14, -34, 20, 13);
    g.restore();
    for (const [x, y] of [[14, -40], [40, -14]]) poly(g, [x + 5, y - 8, x - 4, y + 2, x + 2, y + 2, x - 3, y + 11, x + 8, y - 1, x + 2, y - 1], mix(c, '#ffffff', 0.4));
  },
  rocket(g, c) {
    g.save(); g.rotate(0.7);
    poly(g, [-14, 8, -30, 28, -14, 24], rgba(c, 0.6), c, 3); poly(g, [14, 8, 30, 28, 14, 24], rgba(c, 0.6), c, 3);
    g.beginPath(); g.moveTo(0, -48); g.quadraticCurveTo(24, -20, 13, 26); g.lineTo(-13, 26); g.quadraticCurveTo(-24, -20, 0, -48);
    g.fillStyle = mix('#0b1524', c, 0.6); g.fill(); g.strokeStyle = mix(c, '#ffffff', 0.25); g.lineWidth = 4; g.stroke();
    circle(g, 0, -12, 7, '#0b1524', mix(c, '#ffffff', 0.5), 3);
    for (const x of [-10, 0, 10]) poly(g, [x - 4, 31, x, x ? 46 : 54, x + 4, 31], mix(c, '#ffffff', 0.5));
    g.restore();
  },
  satellite(g, c) {
    g.strokeStyle = c; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, 0, 48, 24, -0.9, 0, TAU); g.stroke();
    g.save(); g.rotate(0.75);
    for (const s of [-1, 1]) {
      poly(g, [s * 13, 0, s * 20, 0], null, c, 5, false);
      poly(g, [s * 20, -13, s * 48, -13, s * 48, 13, s * 20, 13], mix('#0b1524', c, 0.4), c, 3);
      for (const x of [29, 39]) poly(g, [s * x, -13, s * x, 13], null, c, 2, false);
      poly(g, [s * 20, 0, s * 48, 0], null, c, 2, false);
    }
    poly(g, [-12, -14, 12, -14, 12, 14, -12, 14], mix('#0b1524', c, 0.75), mix(c, '#ffffff', 0.4), 3);
    circle(g, 0, 0, 5, '#fff');
    g.beginPath(); g.arc(0, 30, 13, Math.PI, 0); g.fillStyle = c; g.fill(); poly(g, [0, 16, 0, 40], null, c, 3, false);
    g.restore();
  },
  aura(g, c) {
    circle(g, 0, 0, 40, rgba(c, 0.25), c, 3.5);
    g.strokeStyle = rgba(c, 0.8); g.lineWidth = 2.5;
    for (const a of [0.5, -0.5, Math.PI / 2]) { g.beginPath(); g.ellipse(0, 0, 49, 20, a, 0, TAU); g.stroke(); }
    poly(g, regular(6, 19), rgba(c, 0.5), mix(c, '#ffffff', 0.4), 3);
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate(i / 6 * TAU); poly(g, [0, -8, 0, -20, 5, -26, -2, -30, 2, -38], null, mix(c, '#ffffff', 0.5), 2.2, false); g.restore();
    }
    circle(g, 0, 0, 8, '#fff');
  },
  rate(g, c) {
    [-26, 0, 26].forEach((y, i) => {
      poly(g, [-44 + i * 6, y, -14 + i * 6, y], null, rgba(c, 0.6), 4, false);
      poly(g, [-8 + i * 4, y - 8, 22 + i * 4, y - 8, 36 + i * 4, y, 22 + i * 4, y + 8, -8 + i * 4, y + 8], mix('#0b1524', c, 0.65), mix(c, '#ffffff', 0.3), 3);
    });
  },
  pierce(g, c) {
    circle(g, 0, 0, 25, rgba(c, 0.25), c, 4); circle(g, 0, 0, 13, null, rgba(c, 0.7), 3);
    poly(g, [-46, 46, 26, -26], null, mix(c, '#ffffff', 0.6), 6, false);
    poly(g, [48, -48, 38, -12, 12, -38], mix(c, '#ffffff', 0.5), c, 3);
  },
  repair(g, c) {
    poly(g, regular(6, 46), rgba(c, 0.25), c, 4);
    poly(g, [-9, -27, 9, -27, 9, -9, 27, -9, 27, 9, 9, 9, 9, 27, -9, 27, -9, 9, -27, 9, -27, -9, -9, -9], mix('#0b1524', c, 0.75), mix(c, '#ffffff', 0.5), 3);
  },
  laser(g, c) {
    poly(g, [44, -44, -12, 18, -20, 10], mix(c, '#ffffff', 0.35), c, 3);
    poly(g, regular(7, 26, 0.3, 9).map((v, i) => i % 2 ? v + 20 : v - 20), c); circle(g, -20, 20, 7, '#fff');
  },
  orbit(g, c) {
    circle(g, 0, 0, 15, c, mix(c, '#ffffff', 0.5), 4);
    g.strokeStyle = c; g.lineWidth = 5;
    for (const a of [0.3, 0.3 + Math.PI]) { g.beginPath(); g.arc(0, 0, 36, a, a + 2.3); g.stroke(); circle(g, Math.cos(a) * 36, Math.sin(a) * 36, 7, mix(c, '#ffffff', 0.5)); }
  },
  dash(g, c) {
    [-30, -4, 22].forEach((x, i) => poly(g, [x - 8, -28, x + 14, 0, x - 8, 28], null, rgba(c, 0.4 + i * 0.3), 8, false));
  },
  fan(g, c) {
    for (const a of [-0.7, -0.35, 0, 0.35, 0.7]) { g.save(); g.translate(0, 38); g.rotate(a); poly(g, [0, -22, 0, -74], null, mix(c, '#ffffff', 0.3), 6, false); g.restore(); }
    circle(g, 0, 38, 8, c);
  },
  clock(g, c) {
    circle(g, 0, 5, 37, null, c, 6); poly(g, [0, 5, 0, -16], null, c, 5, false); poly(g, [0, 5, 13, 14], null, c, 5, false);
    poly(g, [-9, -45, 9, -45], null, c, 7, false); poly(g, [28, -32, 36, -24], null, c, 6, false);
  },
  skull(g, c) {
    g.beginPath(); g.arc(0, -7, 23, Math.PI * 0.82, Math.PI * 0.18); g.lineTo(12, 12); g.lineTo(12, 24); g.lineTo(-12, 24); g.lineTo(-12, 12); g.closePath();
    g.fillStyle = c; g.fill();
    circle(g, -9, -5, 6, '#130a12'); circle(g, 9, -5, 6, '#130a12'); poly(g, [0, 3, 4, 10, -4, 10], '#130a12');
    poly(g, [-4, 17, -4, 24], null, '#130a12', 2, false); poly(g, [4, 17, 4, 24], null, '#130a12', 2, false);
  },
  target(g, c) {
    circle(g, 0, 0, 38, null, c, 4);
    for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * TAU / 4); poly(g, [0, -49, 0, -28], null, c, 5, false); g.restore(); }
    g.save(); g.scale(0.9, 0.9); ICONS.skull(g, c); g.restore();
  },
  badge(g, c) {
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) poly(g, [s * 34, -18 + i * 13, s * (58 - i * 6), -24 + i * 13, s * (54 - i * 6), -14 + i * 13, s * 34, -8 + i * 13], c);
    poly(g, regular(6, 38), mix('#0b1524', c, 0.45), mix(c, '#ffffff', 0.2), 4);
    text(g, 'LVL', 0, 1, 23, '#fff', { align: 'center', weight: 700 });
  },
  coin(g, c) {
    const grad = g.createLinearGradient(-30, -40, 30, 40);
    grad.addColorStop(0, '#fff0a0'); grad.addColorStop(0.5, c); grad.addColorStop(1, '#a86400');
    circle(g, 0, 0, 42, grad, '#ffe88a', 5); circle(g, 0, 0, 30, null, '#8a5200', 4);
    poly(g, regular(5, 20, -Math.PI / 2, 9), '#fff3b8');
  },
  heart(g, c) {
    g.beginPath(); g.moveTo(0, 38); g.bezierCurveTo(-70, -8, -34, -56, 0, -20); g.bezierCurveTo(34, -56, 70, -8, 0, 38); g.fillStyle = c; g.fill();
  },
  run(g, c) {
    circle(g, 14, -34, 9, c);
    poly(g, [8, -20, -4, 6, 14, 20, 8, 42], null, c, 9, false); poly(g, [-4, 6, -14, 26, -34, 28], null, c, 9, false);
    poly(g, [-18, -4, -10, -20, 8, -20, 20, -6, 34, -8], null, c, 7, false);
    poly(g, [-48, -14, -28, -14], null, c, 5, false); poly(g, [-50, 4, -30, 4], null, c, 5, false);
  },
  reload(g, c) {
    g.strokeStyle = c; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 32, -0.2, Math.PI * 1.6); g.stroke(); poly(g, [2, -50, 30, -32, 2, -14], c);
  },
  dice(g, c) {
    poly(g, [0, -42, 38, -22, 38, 22, 0, 42, -38, 22, -38, -22], rgba(c, 0.3), c, 5);
    poly(g, [-38, -22, 0, 0, 38, -22], null, c, 5, false); poly(g, [0, 0, 0, 42], null, c, 5, false);
    for (const [x, y] of [[0, -21], [-24, 2], [-13, 20], [19, 10]]) circle(g, x, y, 5, c);
  },
  play(g, c) { poly(g, [-26, -36, 34, 0, -26, 36], c); poly(g, [-40, -36, -40, 36], null, c, 6, false); },
  pause(g, c) { g.fillStyle = c; g.fillRect(-26, -32, 17, 64); g.fillRect(9, -32, 17, 64); },
  sound(g, c) {
    poly(g, [-42, -14, -24, -14, 0, -36, 0, 36, -24, 14, -42, 14], c);
    g.strokeStyle = c; g.lineWidth = 7; for (const r of [18, 36]) { g.beginPath(); g.arc(4, 0, r, -0.8, 0.8); g.stroke(); }
  },
  mute(g, c) { poly(g, [-42, -14, -24, -14, 0, -36, 0, 36, -24, 14, -42, 14], c); poly(g, [14, -16, 42, 16], null, C.magenta, 8, false); poly(g, [42, -16, 14, 16], null, C.magenta, 8, false); },
  plasma(g, c) {
    poly(g, [-46, 30, 30, -46, 46, -30, -30, 46], rgba(c, 0.3), c, 3);
    poly(g, [-38, 38, 38, -38], null, c, 13, false); poly(g, [-38, 38, 38, -38], null, '#ffffff', 5, false);
    circle(g, -30, 30, 14, mix(c, '#ffffff', 0.4), '#ffffff', 3);
  },
  tesla(g, c) {
    circle(g, 0, 0, 34, null, c, 6); circle(g, 0, 0, 43, null, rgba(c, 0.5), 3);
    for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * TAU / 4); circle(g, 0, -34, 9, mix(c, '#ffffff', 0.5), c, 3); g.restore(); }
    poly(g, [7, -22, -11, 4, 0, 4, -7, 22, 12, -5, 1, -5], '#ffffff', c, 2.5);
  },
  storm(g, c) {
    g.beginPath(); g.arc(-18, -14, 17, Math.PI * 0.6, Math.PI * 1.6); g.arc(4, -26, 20, Math.PI * 1.1, Math.PI * 1.9); g.arc(26, -12, 15, -Math.PI * 0.5, Math.PI * 0.5); g.closePath();
    g.fillStyle = rgba(c, 0.4); g.fill(); g.strokeStyle = c; g.lineWidth = 4; g.stroke();
    for (const [x, y] of [[-20, 10], [4, 14], [26, 8]]) poly(g, [x + 5, y, x - 7, y + 18, x + 1, y + 18, x - 5, y + 36, x + 11, y + 13, x + 3, y + 13], '#ffffff', c, 2.5);
  },
  chest(g, c) {
    poly(g, [-42, -6, 42, -6, 38, 36, -38, 36], mix('#141022', c, 0.35), c, 5);
    poly(g, [-44, -10, -36, -34, 36, -34, 44, -10], mix('#141022', c, 0.6), mix(c, '#ffffff', 0.3), 5);
    poly(g, [-22, -34, -22, 36], null, c, 4, false); poly(g, [22, -34, 22, 36], null, c, 4, false);
    poly(g, regular(4, 14), '#ffffff', c, 3);
  },
  beacon(g, c) {
    poly(g, [-18, 44, 0, -8, 18, 44], rgba(c, 0.3), c, 5); poly(g, [-11, 24, 11, 24], null, c, 4, false);
    circle(g, 0, -14, 8, '#ffffff', c, 3); g.strokeStyle = c; g.lineWidth = 5;
    for (const rad of [20, 34]) for (const a of [0, Math.PI]) { g.beginPath(); g.arc(0, -14, rad, a - 0.7, a + 0.7); g.stroke(); }
  },
  trophy(g, c) {
    poly(g, [-24, -40, 24, -40, 20, 0, 6, 12, -6, 12, -20, 0], mix('#0b1524', c, 0.6), mix(c, '#ffffff', 0.3), 4);
    for (const d of [-1, 1]) poly(g, [d * 24, -32, d * 42, -32, d * 36, -8, d * 21, -4], null, c, 5, false);
    poly(g, [0, 12, 0, 30], null, c, 8, false); poly(g, [-20, 40, -14, 28, 14, 28, 20, 40], c);
    g.save(); g.translate(0, -16); poly(g, regular(5, 13, -Math.PI / 2, 5.5), '#ffffff'); g.restore();
  },
  overdrive(g, c) {
    for (const d of [-22, 0, 22]) poly(g, [-26, d + 20, 0, d - 6, 26, d + 20], null, d < 0 ? '#ffffff' : c, 9, false);
  },
  check(g, c) { poly(g, [-32, 2, -10, 26, 34, -26], null, c, 13, false); },
  prev(g, c) { poly(g, [16, -34, -18, 0, 16, 34], null, c, 11, false); },
  next(g, c) { poly(g, [-16, -34, 18, 0, -16, 34], null, c, 11, false); }
};
function icon(name, x, y, size, color, blur = 5) {
  blit(centered(`i|${name}|${size}|${color}|${blur}`, size * 1.7, g => {
    g.scale(size / 100, size / 100);
    g.shadowColor = color;
    g.shadowBlur = blur * view.scale;
    ICONS[name](g, color);
  }), x, y);
}

/* ====================== 6. VAISSEAUX ET ENNEMIS ===================== */
// Modèles vus de dessus, nez vers le haut, dans un repère d'environ -170 à 170.
const HULLS = {
  viper(g, m) {
    m.both(() => {
      m.metal([-98, -28, -92, -28, -90, 22, -100, 22]);
      m.plate([-40, -36, -76, 4, -150, 50, -146, 92, -118, 74, -40, 62], 0.42);
      m.plate([-154, 14, -140, 44, -128, 84, -152, 94], 0.7);
      m.plate([-23, -160, -42, -122, -58, -72, -40, -34, -24, -18, -22, -90], 0.75);
      m.line([-70, 14, -52, 50]); m.line([-108, 30, -92, 62]);
      m.metal([-52, 58, -24, 58, -26, 94, -48, 94]);
      m.plate([-42, 40, -84, 104, -54, 98, -34, 74], 0.6);
      m.plate([-30, -30, -44, 10, -36, 58, -20, 78, -16, 0], 0.55);
    });
    m.plate([0, -116, 17, -72, 25, -4, 14, 72, 6, 104, -6, 104, -14, 72, -25, -4, -17, -72], 0.8);
    m.canopy(-44, 12, 40);
  },
  falcon(g, m) {
    m.both(() => {
      m.metal([-111, -56, -104, -56, -102, 68, -113, 68]);
      m.plate([-34, -66, -62, -36, -152, 24, -154, 64, -62, 52, -30, 74], 0.45);
      m.line([-64, -30, -62, 46]); m.line([-104, 0, -104, 54]);
      m.metal([-160, -50, -154, -50, -152, 0, -162, 0]);
      m.plate([-168, -2, -148, -2, -146, 66, -152, 78, -164, 78, -170, 66], 0.65);
      m.plate([-46, 48, -100, 118, -76, 134, -28, 98], 0.6);
      m.metal([-50, 72, -22, 72, -24, 106, -46, 106]);
      m.plate([-32, -62, -40, 20, -34, 76, -18, 86, -18, -40], 0.55);
    });
    m.plate([0, -160, 16, -120, 27, -62, 30, 34, 16, 108, -16, 108, -30, 34, -27, -62, -16, -120], 0.72);
    m.metal([0, -160, 14, -124, -14, -124]);
    m.canopy(-66, 14, 40);
  },
  titan(g, m) {
    m.both(() => {
      m.plate([-102, -26, -92, -62, -84, -20], 0.8);
      m.plate([-78, -22, -160, 10, -168, 32, -164, 84, -138, 88, -74, 66], 0.5);
      m.line([-120, 0, -118, 76]); m.line([-150, 26, -146, 74]);
      m.metal([-74, -128, -42, -128, -40, 74, -76, 74]);
      m.plate([-76, -154, -40, -154, -38, -124, -78, -124], 0.65);
      m.line([-66, -148, -66, -130]); m.line([-50, -148, -50, -130]);
      m.metal([-98, 60, -76, 60, -78, 96, -94, 96]); m.metal([-64, 76, -34, 76, -36, 112, -60, 112]);
      m.plate([-44, -36, -78, -12, -74, 58, -34, 44], 0.75);
    });
    m.plate([-16, -112, 16, -112, 34, -62, 46, -20, 32, 22, 22, 60, 16, 116, -16, 116, -22, 60, -32, 22, -46, -20, -34, -62], 0.7);
    m.canopy(-52, 18, 36);
    m.plate([-14, 38, 14, 38, 18, 72, 0, 104, -18, 72], 0.9);
  }
};
const ENGINES = {
  viper: [[-37, 94, 1], [37, 94, 1]],
  falcon: [[-35, 106, 1], [35, 106, 1], [-158, 78, 0.45], [158, 78, 0.45]],
  titan: [[-48, 112, 1.1], [48, 112, 1.1], [-86, 96, 0.7], [86, 96, 0.7]]
};
function shipSprite(ship, size) {
  return centered(`ship|${ship.id}|${size}`, size * 1.35, g => {
    const k = size / 340, base = ship.color;
    g.scale(k, k);
    const lw = Math.max(3, 1.2 / k);
    const model = {
      both(fn) { fn(); g.save(); g.scale(-1, 1); fn(); g.restore(); },
      plate(pts, light) {
        const grad = g.createLinearGradient(-60, -160, 60, 120);
        grad.addColorStop(0, mix('#0d1c2c', mix(base, '#ffffff', 0.45), light));
        grad.addColorStop(1, mix('#0a1420', base, light * 0.85));
        poly(g, pts, grad, mix(base, '#ffffff', 0.35), lw);
      },
      metal(pts) { poly(g, pts, '#38495a', mix(base, '#0a1420', 0.45), lw * 0.8); },
      line(pts) { poly(g, pts, null, mix('#0a1420', base, 0.35), lw * 0.7, false); },
      canopy(y, rx, ry) {
        g.beginPath(); g.ellipse(0, y, rx, ry, 0, 0, TAU);
        g.fillStyle = '#0a2233'; g.fill(); g.strokeStyle = mix(base, '#ffffff', 0.6); g.lineWidth = lw; g.stroke();
        g.beginPath(); g.ellipse(-rx * 0.3, y - ry * 0.25, rx * 0.35, ry * 0.5, 0, 0, TAU); g.fillStyle = rgba(mix(base, '#ffffff', 0.7), 0.7); g.fill();
      }
    };
    g.shadowColor = ship.glow;
    g.shadowBlur = 11 * view.scale;
    HULLS[ship.id](g, model);
    g.shadowBlur = 0;
    HULLS[ship.id](g, model);
  });
}
function flameSprite(color) {
  return sprite('flame' + color, 40, 110, g => {
    g.translate(20, 4);
    g.shadowColor = color; g.shadowBlur = 8 * view.scale;
    for (const [w, h, col] of [[11, 96, rgba(color, 0.55)], [6, 62, '#ffffff']]) {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, col); grad.addColorStop(1, rgba(color, 0));
      g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(-w * 0.8, h * 0.4, 0, h); g.quadraticCurveTo(w * 0.8, h * 0.4, w, 0); g.closePath();
      g.fillStyle = grad; g.fill();
    }
  });
}
function drawShip(ship, x, y, size, angle, thrust, time) {
  const k = size / 340, flame = flameSprite(ship.glow);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ENGINES[ship.id].forEach(([ex, ey, s], i) => {
    const len = (0.55 + thrust * 0.75 + Math.sin(time * 40 + i * 2) * 0.1) * s;
    ctx.drawImage(flame.c, (ex - 28 * s) * k, (ey - 6) * k, 56 * s * k, 150 * len * k);
  });
  blit(shipSprite(ship, size), 0, 0);
  ctx.restore();
}

function paintEnemy(g, type, r, c = ENEMIES[type].color) {
  const light = mix(c, '#ffffff', 0.45);
  if (type === 'hunter') {
    for (let i = 0; i < 3; i++) {
      g.save(); g.rotate(i * TAU / 3);
      for (const x of [-0.5, 0, 0.5]) poly(g, [(x - 0.13) * r, r * 0.6, x * r, r * 0.92, (x + 0.13) * r, r * 0.6], rgba(c, 0.8));
      g.restore();
    }
    poly(g, regular(3, r * 1.25), mix('#1a0a12', c, 0.25), c, r * 0.13);
    poly(g, regular(3, r * 0.78), mix('#1a0a12', c, 0.45), light, r * 0.08);
    poly(g, regular(3, r * 0.36), light);
  } else if (type === 'swarm') {
    poly(g, [0, -r * 1.3, r * 0.95, 0, 0, r * 1.3, -r * 0.95, 0], mix('#1a1008', c, 0.35), c, r * 0.2);
    poly(g, [-r * 0.95, 0, 0, -r * 0.4, r * 0.95, 0, 0, r * 0.4], null, light, r * 0.1);
    poly(g, [0, -r * 0.4, r * 0.4, 0, 0, r * 0.4, -r * 0.4, 0], '#fff0c8');
  } else if (type === 'tank') {
    poly(g, regular(6, r), mix('#120a1e', c, 0.25), c, r * 0.1);
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate(i * TAU / 6);
      poly(g, [-r * 0.32, -r * 1.02, r * 0.32, -r * 1.02, r * 0.24, -r * 0.76, -r * 0.24, -r * 0.76], mix('#120a1e', c, 0.65), light, r * 0.05);
      g.restore();
    }
    poly(g, regular(6, r * 0.58), '#160c28', light, r * 0.09);
    g.save(); g.scale(r * 0.0075, r * 0.0075); ICONS.shield(g, c); g.restore();
  } else {
    poly(g, regular(5, r * 1.15, -Math.PI / 2, r * 0.52), mix('#1a0818', c, 0.35), c, r * 0.12);
    poly(g, regular(5, r * 0.8, -Math.PI / 2, r * 0.36), null, light, r * 0.06);
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; circle(g, Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15, r * 0.15, light, c, r * 0.06); }
    circle(g, 0, 0, r * 0.26, c, '#fff', r * 0.08);
  }
}
function enemySprite(type, r, flash, color = ENEMIES[type].color) {
  return centered(`e|${type}|${r}|${flash ? 1 : 0}|${color}`, r * 3.8, g => {
    g.shadowColor = color;
    g.shadowBlur = Math.min(14, r * 0.55) * view.scale;
    paintEnemy(g, type, r, color);
    if (flash) {
      g.shadowBlur = 0; g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.75;
      g.fillStyle = '#fff'; g.fillRect(-r * 2, -r * 2, r * 4, r * 4);
    }
  });
}
const gemSprite = tier => centered('gem' + tier, 44, g => {
  const c = ['#3fa9ff', '#1fe0a0', '#9a6bff'][tier], k = 0.85 + tier * 0.2;
  g.rotate(0.25); g.scale(k, k);
  g.shadowColor = c; g.shadowBlur = 8 * view.scale;
  poly(g, [-4, -10, 4, -10, 8, -5, 8, 5, 4, 10, -4, 10, -8, 5, -8, -5], mix('#0a1830', c, 0.7), mix(c, '#ffffff', 0.35), 1.6);
  g.shadowBlur = 0;
  poly(g, [-2, -6, 3, -6, 4, 3, 1, 6, -4, 5, -4, -3], mix(c, '#ffffff', 0.5));
});
const orbSprite = color => centered('orb' + color, 52, g => {
  g.shadowColor = color; g.shadowBlur = 12 * view.scale;
  circle(g, 0, 0, 10, mix('#200008', color, 0.75), color, 3); circle(g, 0, 0, 5, '#ffe4e0');
});
const shotSprite = ship => sprite('shot' + ship.id, 70, 34, g => {
  g.translate(35, 17); g.shadowColor = ship.glow; g.shadowBlur = 10 * view.scale;
  if (ship.id === 'titan') {
    g.fillStyle = rgba(ship.glow, 0.5); g.beginPath(); g.ellipse(-6, 0, 20, 8, 0, 0, TAU); g.fill();
    circle(g, 4, 0, 8, ship.color, '#fff3c0', 2); circle(g, 4, 0, 4, '#ffffff');
  } else {
    const grad = g.createLinearGradient(-26, 0, 22, 0);
    grad.addColorStop(0, rgba(ship.glow, 0)); grad.addColorStop(0.7, ship.color); grad.addColorStop(1, '#ffffff');
    poly(g, [-26, 0, 8, -4.5, 24, 0, 8, 4.5], grad);
  }
});
const droneSprite = () => centered('drone', 56, g => {
  g.shadowColor = C.cyan; g.shadowBlur = 8 * view.scale;
  for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * TAU / 4 + TAU / 8); poly(g, [-5, -9, 5, -9, 6, -18, -6, -18], '#23475c', '#6fdcff', 1.6); g.restore(); }
  circle(g, 0, 0, 11, '#12293a', '#6fdcff', 2.4); circle(g, 0, 0, 5, '#e6fbff');
});

/* ============================= 7. AUDIO ============================= */
// Moteur synthwave procédural : aucun fichier, tout est synthétisé.
//
//   musique : pistes -> bus -> filtre passe-bas -> volume de scène -+
//   effets  : voix -> bus SFX --------------------------------------+-> master -> compresseur -> sortie
const TEMPO = { hangar: 90, arena: 112, combat: 112 * 1.15 };   // combat : élite ou boss, +15 %
const SCENE_VOLUME = { hangar: 0.85, arena: 0.9, combat: 1 };
const MUFFLED_HZ = 520, OPEN_HZ = 17000;
// Accords (notes MIDI), un par mesure de 16 pas.
const PROGRESSIONS = {
  hangar: [[57, 60, 64, 71], [53, 57, 60, 64], [48, 52, 55, 59], [52, 55, 59, 62]],   // Am9 Fmaj7 Cmaj7 Em7
  arena:  [[57, 60, 64, 69], [53, 57, 60, 65], [48, 52, 55, 60], [55, 59, 62, 67]],   // Am  F  C  G
  combat: [[57, 60, 64, 69], [57, 60, 64, 69], [53, 57, 60, 65], [52, 56, 59, 64]]    // Am  Am F  E
};
const ARP_SHAPE = [0, 1, 2, 3, 2, 1, 2, 3];
const PENTATONIC = [0, 3, 5, 7, 10];
const MAX_VOICES = 48, HARD_VOICES = 110;
// Jingles jamais sacrifiés, et délais minimaux des sons les plus lourds.
const VITAL_SFX = new Set(['level', 'chest', 'win', 'lose', 'bossBoom']);
const HEAVY_GAP = { bigKill: 0.14, shield: 0.2, elite: 1, alarm: 1.5 };
// Sons sacrifiés en premier quand trop de voix jouent en même temps.
const MINOR_SFX = new Set(['viper', 'falcon', 'titan', 'hit', 'kill', 'gem', 'coin', 'zap', 'beam', 'enemyShot']);
const midiHz = n => 440 * Math.pow(2, (n - 69) / 12);
const jitter = () => 1 + rand(-0.08, 0.08);     // ±8 % : jamais deux tirs identiques

const audio = {
  ac: null, output: null, master: null, sfx: null, tracks: null, noise: null, grit: null,
  last: {}, voices: 0, step: 0, nextNote: 0, bpm: TEMPO.hangar, scene: 'hangar',
  gemCombo: 0, gemTime: -9,

  // Doit être appelé depuis un geste utilisateur (exigence des navigateurs mobiles).
  unlock() {
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.build(new AC()); }
      catch (err) { console.warn('Audio indisponible.', err); this.ac = null; return; }
    }
    // « suspended » partout ; Safari iOS connaît aussi « interrupted » (appel, verrouillage).
    if (this.ac.state !== 'running' && !document.hidden) {
      this.ac.resume().catch(() => {});
      // iOS ne s'ouvre vraiment qu'après la lecture d'un tampon, même muet.
      const s = this.ac.createBufferSource();
      s.buffer = this.ac.createBuffer(1, 1, this.ac.sampleRate);
      s.connect(this.ac.destination);
      s.start(0);
    }
  },
  build(ac) {
    this.ac = ac;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
    // Limiteur final : empêche toute saturation quand tout explose à la fois.
    const limiter = ac.createDynamicsCompressor(), trim = ac.createGain();
    limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.1;
    trim.gain.value = 0.85;
    comp.connect(limiter); limiter.connect(trim); trim.connect(ac.destination);
    this.output = trim;
    this.master = ac.createGain();
    this.master.gain.value = save.muted ? 0 : 0.55;
    this.master.connect(comp);
    this.sfx = ac.createGain();
    this.sfx.gain.value = save.sfxOff ? 0 : 1;
    this.sfx.connect(this.master);
    this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.grit = new Float32Array(1024);        // courbe de saturation de la basse de combat
    for (let i = 0; i < 1024; i++) this.grit[i] = Math.tanh((i / 512 - 1) * 3.5);
    window.setInterval(() => this.music(), 40);
  },

  /* --- réglages --- */
  setMuted(muted) {
    if (!this.ac) return;
    this.master.gain.setTargetAtTime(muted ? 0 : 0.55, this.ac.currentTime, 0.02);
    this.applyChannels();
  },
  applyChannels() {
    if (!this.ac) return;
    this.sfx.gain.setTargetAtTime(save.sfxOff ? 0 : 1, this.ac.currentTime, 0.02);
    if (save.muted || save.musicOff) this.stopMusic();
  },

  /* --- synthèse --- */
  // Enveloppe commune : attaque, maintien éventuel puis extinction exponentielle.
  envelope(t, dur, vol, attack = 0.005, hold = 0) {
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    if (hold) g.gain.setValueAtTime(vol, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  },
  filter(t, dur, type, from, to, q = 0.8) {
    const f = this.ac.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    return f;
  },
  route(source, t, dur, nodes, o) {
    const out = o.dest || this.sfx;
    let node = source;
    for (const next of nodes) { node.connect(next); node = next; }
    node.connect(out);
    if (out === this.sfx) {
      this.voices++;
      source.onended = () => { this.voices--; };
    }
    source.stop(t + dur + 0.03);
  },
  // Oscillateur de f0 à f1. Options : at, dest, attack, hold, cutoff, cutoffTo, q, detune, shaper.
  tone(type, f0, f1, dur, vol, delay = 0, o = {}) {
    const t = (o.at || this.ac.currentTime) + delay, osc = this.ac.createOscillator(), nodes = [];
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (o.detune) osc.detune.value = o.detune;
    if (o.shaper) { const w = this.ac.createWaveShaper(); w.curve = this.grit; nodes.push(w); }
    if (o.cutoff) nodes.push(this.filter(t, dur, 'lowpass', o.cutoff, o.cutoffTo || o.cutoff, o.q));
    nodes.push(this.envelope(t, dur, vol, o.attack, o.hold));
    osc.start(t);
    this.route(osc, t, dur, nodes, o);
  },
  // Bruit blanc filtré de f0 à f1.
  burst(f0, f1, dur, vol, type = 'lowpass', delay = 0, o = {}) {
    const t = (o.at || this.ac.currentTime) + delay, src = this.ac.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.start(t, Math.random() * 1.5);
    this.route(src, t, dur, [this.filter(t, dur, type, f0, f1, o.q), this.envelope(t, dur, vol, o.attack)], o);
  },
  // Note cristalline : fondamentale et partiel inharmonique, comme un verre.
  crystal(freq, vol, delay = 0, dur = 0.22) {
    this.tone('sine', freq, freq, dur, vol, delay, { attack: 0.002 });
    const partial = Math.min(freq * 2.76, 15000);    // reste sous la limite audible
    this.tone('sine', partial, partial, dur * 0.45, vol * 0.35, delay, { attack: 0.002 });
  },
  // Cuivre synthétique : deux dents de scie désaccordées dont le filtre s'ouvre.
  brass(note, dur, vol, delay = 0, o = {}) {
    const f = midiHz(note);
    for (const detune of [-9, 9]) {
      this.tone('sawtooth', f, f, dur, vol, delay, { ...o, detune, attack: 0.02, hold: dur * 0.45, cutoff: 900, cutoffTo: 4200, q: 1.5 });
    }
  },
  // Chute d'infra-basse + souffle : le « poids » des destructions.
  boom(size, delay = 0) {
    this.tone('sine', 130, 28, 0.45 * size, 0.42, delay, { attack: 0.003 });
    this.tone('triangle', 85, 24, 0.6 * size, 0.2, delay);
    this.burst(3200, 60, 0.5 * size, 0.3, 'lowpass', delay);
    this.burst(7000, 1500, 0.09, 0.14, 'highpass', delay);
  },

  // gap : délai minimal entre deux sons identiques, évite la saturation.
  play(name, gap = 0.04) {
    if (!this.ac || save.muted || save.sfxOff || this.ac.state !== 'running') return;
    const now = this.ac.currentTime;
    if (now - (this.last[name] || -9) < Math.max(gap, HEAVY_GAP[name] || 0)) return;
    if (this.voices > HARD_VOICES && !VITAL_SFX.has(name)) return;
    if (this.voices > MAX_VOICES && MINOR_SFX.has(name)) return;
    this.last[name] = now;
    SFX[name](this);
  },

  /* --- séquenceur --- */
  buildMusic() {
    const ac = this.ac, m = {};
    m.bus = ac.createGain();
    m.lowpass = ac.createBiquadFilter();
    m.lowpass.type = 'lowpass';
    m.lowpass.frequency.value = OPEN_HZ;
    m.lowpass.Q.value = 0.7;
    m.level = ac.createGain();
    m.bus.connect(m.lowpass); m.lowpass.connect(m.level); m.level.connect(this.master);
    m.bass = ac.createGain(); m.drums = ac.createGain(); m.pads = ac.createGain(); m.arp = ac.createGain();
    for (const track of [m.bass, m.drums, m.pads, m.arp]) track.connect(m.bus);
    // Écho années 80 sur les arpèges.
    m.delay = ac.createDelay(1);
    const feedback = ac.createGain(), wet = ac.createGain();
    feedback.gain.value = 0.38; wet.gain.value = 0.45;
    m.arp.connect(m.delay); m.delay.connect(feedback); feedback.connect(m.delay); m.delay.connect(wet); wet.connect(m.bus);
    this.tracks = m;
    this.step = 0;
    this.nextNote = 0;
  },
  // Débranche la sortie : les notes déjà programmées se taisent.
  stopMusic() {
    if (!this.tracks) return;
    this.tracks.level.disconnect();
    this.tracks = null;
  },
  sceneNow() {
    if (!run || state === 'end') return 'hangar';
    const danger = !run.over && (run.boss || run.enemies.some(e => e.elite && !e.dead));
    return danger ? 'combat' : 'arena';
  },
  music() {
    if (!this.ac || save.muted || save.musicOff || this.ac.state !== 'running') return;
    if (!this.tracks) this.buildMusic();
    const m = this.tracks, now = this.ac.currentTime, scene = this.sceneNow();
    if (scene !== this.scene) { this.scene = scene; this.step = 0; }   // la nouvelle section démarre sur un temps fort
    // Level-up, pause et coffre : musique étouffée.
    const muffled = state === 'levelup' || state === 'pause' || state === 'reward';
    m.lowpass.frequency.setTargetAtTime(muffled ? MUFFLED_HZ : OPEN_HZ, now, muffled ? 0.07 : 0.16);
    m.level.gain.setTargetAtTime(SCENE_VOLUME[scene] * (muffled ? 0.75 : 1), now, 0.2);
    if (this.nextNote < now) this.nextNote = now + 0.05;
    while (this.nextNote < now + 0.18) {
      this.bpm += (TEMPO[scene] - this.bpm) * 0.12;
      const beat = 60 / this.bpm / 4;
      m.delay.delayTime.setTargetAtTime(beat * 3, now, 0.1);
      const i = this.step % 16, bar = Math.floor(this.step / 16), chords = PROGRESSIONS[scene], chord = chords[bar % chords.length];
      this.playStep(scene, i, bar, chord, this.nextNote, beat);
      this.step++;
      this.nextNote += beat;
    }
  },
  playStep(scene, i, bar, chord, at, beat) {
    const m = this.tracks, calm = scene === 'hangar', combat = scene === 'combat', root = chord[0];
    const bass = { at, dest: m.bass }, drum = { at, dest: m.drums }, pad = { at, dest: m.pads }, arp = { at, dest: m.arp };

    /* 1. basse : dent de scie filtrée */
    const pluck = (note, dur, vol, open, close, q, shaper) => {
      const f = midiHz(note);
      this.tone('sawtooth', f, f, dur, vol, 0, { ...bass, cutoff: open, cutoffTo: close, q, shaper });
      this.tone('square', f / 2, f / 2, dur, vol * 0.35, 0, { ...bass, cutoff: 260 });
    };
    if (calm) { if (i === 0) pluck(root - 24, beat * 15, 0.07, 520, 140, 2); }
    else if (combat) {
      if (i % 4 !== 0) pluck(root - 24 + (i % 4 === 2 ? 12 : 0), beat * 0.95, 0.075, 2600, 260, 9, true);
      else pluck(root - 24, beat * 0.9, 0.06, 1500, 180, 8, true);
    } else if (i % 2 === 0) pluck(root - 24 + (i % 4 === 2 ? 12 : 0), beat * 1.7, 0.1, 1300, 170, 6);

    /* 2. batterie : kick, snare (bruit filtré), charleston */
    const kick = vol => {
      this.tone('sine', 165, 44, 0.17, vol, 0, { ...drum, attack: 0.002 });
      this.tone('triangle', 1100, 120, 0.018, vol * 0.35, 0, drum);
    };
    const snare = vol => {
      this.burst(2100, 1500, 0.17, vol, 'bandpass', 0, { ...drum, q: 0.9 });
      this.burst(6500, 4000, 0.11, vol * 0.55, 'highpass', 0, drum);
      this.tone('triangle', 230, 150, 0.09, vol * 0.8, 0, drum);
    };
    const hat = (vol, dur) => this.burst(9000, 8000, dur, vol, 'highpass', 0, drum);
    if (calm) {
      if (i === 0) kick(0.12);
      if (i === 8) hat(0.018, 0.09);
    } else {
      if (i % 4 === 0 || (combat && (i === 14 || (i === 7 && bar % 2)))) kick(0.3);
      if (i === 4 || i === 12) snare(0.13);
      if (combat) hat(i % 4 === 2 ? 0.05 : 0.025, i % 4 === 2 ? 0.1 : 0.035);
      else if (i % 4 === 2) hat(0.045, 0.05);
      if (bar % 8 === 7 && i >= 12) snare(0.06 + (i - 12) * 0.02);        // relance toutes les 8 mesures
    }

    /* 3. nappes et arpèges */
    if (i === 0) {
      for (const n of chord.slice(0, 3)) for (const detune of [-8, 8]) {
        this.tone('sawtooth', midiHz(n), midiHz(n), beat * 16, calm ? 0.022 : 0.012, 0,
          { ...pad, detune, attack: beat * (calm ? 4 : 1.5), hold: beat * 8, cutoff: calm ? 900 : 1500, cutoffTo: calm ? 1800 : 900 });
      }
    }
    const every = calm ? 4 : combat ? 1 : 2;
    if (i % every === 0 && !(calm && bar % 4 === 0)) {
      const n = chord[ARP_SHAPE[Math.floor((bar * 16 + i) / every) % ARP_SHAPE.length]];
      const f = midiHz(n + (calm || combat || bar % 8 >= 4 ? 12 : 0));
      this.tone(calm ? 'triangle' : 'square', f, f, beat * (calm ? 3 : 0.9), calm ? 0.05 : 0.018, 0, { ...arp, cutoff: 3800, cutoffTo: 1200 });
    }
    // Sirène grave pendant le combat.
    if (combat && i === 0 && bar % 2 === 0) this.tone('sawtooth', midiHz(root - 12), midiHz(root - 13), beat * 14, 0.035, 0, { ...pad, cutoff: 700, hold: beat * 6 });
  }
};

/* --- catalogue des bruitages --- */
const SFX = {
  /* Tirs : hauteur variable à chaque fois */
  viper: a => {
    const k = jitter();
    a.tone('square', 1250 * k, 210 * k, 0.085, 0.03, 0, { cutoff: 4500, cutoffTo: 1200 });
    a.tone('sine', 2400 * k, 600 * k, 0.05, 0.02);
    a.burst(8000, 3000, 0.025, 0.02, 'highpass');
  },
  falcon: a => {
    const k = jitter();
    for (const detune of [-14, 14]) a.tone('sawtooth', 880 * k, 170 * k, 0.11, 0.025, 0, { detune, cutoff: 3800, cutoffTo: 700 });
    a.tone('square', 1500 * k, 380 * k, 0.06, 0.012);
  },
  titan: a => {
    const k = jitter();
    a.tone('sawtooth', 340 * k, 48 * k, 0.24, 0.1, 0, { cutoff: 1800, cutoffTo: 200, q: 5 });
    a.tone('sine', 120 * k, 40 * k, 0.2, 0.16);
    a.burst(1800 * k, 160, 0.14, 0.07);
  },
  // Rayon plasma évolué : bourdonnement continu (les notes se recouvrent) avec battement.
  beam: a => {
    const k = jitter();
    a.tone('sawtooth', 96 * k, 94 * k, 0.26, 0.05, 0, { attack: 0.04, hold: 0.12, cutoff: 1400, cutoffTo: 2100, q: 7 });
    a.tone('sawtooth', 101 * k, 99 * k, 0.26, 0.05, 0, { attack: 0.04, hold: 0.12, cutoff: 2100, cutoffTo: 1300, q: 7 });
    a.tone('sine', 880 * k, 830 * k, 0.24, 0.012, 0, { attack: 0.04, hold: 0.1 });
    a.burst(3400 * k, 2800, 0.22, 0.014, 'bandpass', 0, { attack: 0.04, q: 4 });
  },
  // Arc électrique : crépitement de micro-éclats.
  zap: a => {
    for (let i = 0; i < 4; i++) a.burst(rand(2500, 7500), rand(900, 2500), 0.022, 0.07, 'bandpass', i * rand(0.014, 0.026), { q: 6 });
    a.tone('square', rand(1400, 2100), rand(90, 220), 0.075, 0.022, 0, { cutoff: 5000 });
  },

  /* Impacts et explosions */
  hit: a => { const k = jitter(); a.tone('triangle', 430 * k, 130 * k, 0.05, 0.045); a.burst(4200 * k, 1800, 0.028, 0.035, 'bandpass'); },
  kill: a => {
    const k = jitter();
    a.burst(2600 * k, 120, 0.22, 0.12);
    a.tone('sine', 190 * k, 45, 0.16, 0.13);
    a.tone('square', 520 * k, 60, 0.09, 0.02);
  },
  bigKill: a => a.boom(1.5),
  bossBoom: a => {
    for (let i = 0; i < 8; i++) a.boom(rand(0.7, 1.2), i * 0.24);
    a.tone('sine', 95, 20, 3.4, 0.5, 2.1, { attack: 0.01 });
    a.burst(5200, 35, 2.8, 0.45, 'lowpass', 2.1);
    a.burst(8000, 500, 1.6, 0.14, 'highpass', 2.1);
  },
  hurt: a => { a.tone('sawtooth', 220, 52, 0.26, 0.17, 0, { cutoff: 1500, cutoffTo: 200, q: 6 }); a.tone('sine', 90, 34, 0.24, 0.24); a.burst(1300, 180, 0.17, 0.13); },
  shield: a => { a.tone('sine', 1500, 310, 0.4, 0.17); a.crystal(1760, 0.07, 0.02, 0.4); a.burst(6000, 900, 0.24, 0.08, 'highpass'); },

  /* Récompenses */
  // Gemmes : monte la gamme pentatonique tant qu'on enchaîne.
  gem: a => {
    const now = a.ac.currentTime;
    a.gemCombo = now - a.gemTime < 0.7 ? Math.min(a.gemCombo + 1, 14) : 0;
    a.gemTime = now;
    const note = 76 + PENTATONIC[a.gemCombo % 5] + 12 * Math.floor(a.gemCombo / 5);
    a.crystal(midiHz(note), 0.045);
    a.crystal(midiHz(note + 7), 0.025, 0.035, 0.16);
  },
  coin: a => { a.crystal(988, 0.05, 0, 0.1); a.crystal(1319, 0.05, 0.06, 0.24); },
  // Jingle héroïque : appel de cuivres puis accord majeur tenu.
  level: a => {
    [[60, 0], [64, 0.09], [67, 0.18]].forEach(([n, d]) => a.brass(n + 12, 0.14, 0.05, d));
    for (const n of [72, 76, 79, 84]) a.brass(n, 0.75, 0.028, 0.29);
    a.tone('sine', 130, 130, 0.7, 0.14, 0.29, { hold: 0.2 });
    a.burst(9000, 6000, 0.6, 0.03, 'highpass', 0.29);
  },
  // Fanfare des Coffres Néon : thème de cuivres, arpège cristallin et final.
  chest: a => {
    [[67, 0, 0.13], [72, 0.14, 0.13], [76, 0.28, 0.13], [79, 0.42, 0.3], [76, 0.74, 0.13]].forEach(([n, d, len]) => a.brass(n, len, 0.055, d));
    for (const n of [72, 76, 79, 84]) a.brass(n, 1.5, 0.026, 0.9);
    [0, 4, 7, 11, 12, 16, 19, 24, 28, 31, 36].forEach((n, i) => a.crystal(midiHz(72 + n), 0.04, 0.9 + i * 0.055, 0.35));
    a.boom(0.9);
    a.boom(0.9, 0.9);
    a.burst(10000, 4000, 1.5, 0.04, 'highpass', 0.9);
  },
  buy: a => [76, 80, 83, 88].forEach((n, i) => a.crystal(midiHz(n), 0.08, i * 0.06, 0.3)),
  win: a => {
    [[72, 0], [72, 0.16], [72, 0.32], [76, 0.48], [74, 0.78], [76, 0.94]].forEach(([n, d]) => a.brass(n, 0.2, 0.05, d));
    for (const n of [60, 67, 72, 76, 79, 84]) a.brass(n, 2, 0.022, 1.1);
    a.boom(1.2, 1.1);
  },
  lose: a => {
    [69, 65, 62, 57].forEach((n, i) => a.brass(n, 0.42, 0.045, i * 0.24));
    a.tone('sine', 110, 30, 1.6, 0.22, 0.7);
  },

  /* Interface et événements */
  select: a => { a.crystal(midiHz(76), 0.09, 0, 0.18); a.crystal(midiHz(83), 0.09, 0.06, 0.28); },
  click: a => a.tone('square', 660 * jitter(), 990, 0.045, 0.04, 0, { cutoff: 3500 }),
  deny: a => { a.tone('square', 180, 120, 0.1, 0.08, 0, { cutoff: 1200 }); a.tone('square', 150, 100, 0.14, 0.08, 0.1, { cutoff: 1200 }); },
  dash: a => { a.burst(400, 6500, 0.26, 0.16, 'bandpass', 0, { q: 2 }); a.tone('sine', 240, 1100, 0.2, 0.08); },
  enemyShot: a => { const k = jitter(); a.tone('sawtooth', 480 * k, 150 * k, 0.14, 0.035, 0, { cutoff: 1600, cutoffTo: 400, q: 6 }); },
  hack: a => { const k = jitter(); a.tone('square', 1200 * k, 1200 * k, 0.04, 0.022); a.tone('square', 1800 * k, 1800 * k, 0.04, 0.022, 0.06); },
  hacked: a => [69, 73, 76, 81, 85].forEach((n, i) => { a.tone('square', midiHz(n), midiHz(n), 0.17, 0.04, i * 0.055, { cutoff: 4000 }); a.crystal(midiHz(n + 12), 0.03, i * 0.055); }),
  elite: a => { for (let i = 0; i < 3; i++) { a.brass(55, 0.3, 0.07, i * 0.33); a.brass(49, 0.3, 0.05, i * 0.33); a.boom(0.5, i * 0.33); } },
  wave: a => { a.brass(57, 0.26, 0.05); a.brass(64, 0.45, 0.055, 0.2); },
  alarm: a => { for (let i = 0; i < 4; i++) a.tone('sawtooth', 300, 640, 0.44, 0.11, i * 0.5, { cutoff: 2600, q: 4 }); a.boom(1.4); },
  drum: a => { for (let i = 0; i < 12; i++) a.burst(1900, 800, 0.07, 0.025 + i * 0.008, 'bandpass', i * 0.075); },
  charge: a => { a.tone('sawtooth', 80, 800, 1.2, 0.07, 0, { cutoff: 300, cutoffTo: 4500, q: 8, attack: 0.3 }); a.burst(300, 6000, 1.2, 0.05, 'bandpass', 0, { attack: 0.8 }); },
  laser: a => {
    for (const detune of [-18, 18]) a.tone('sawtooth', 130, 100, 1.5, 0.06, 0, { detune, hold: 1, cutoff: 2400, cutoffTo: 900, q: 6 });
    a.burst(3500, 1400, 1.3, 0.05, 'bandpass', 0, { q: 3 });
    a.tone('sine', 65, 45, 1.3, 0.18);
  }
};

/* ===================== 8. ENTRÉES ET INTERFACE ====================== */
let state = 'hangar';    // hangar | ships | bestiary | play | levelup | reward | pause | end | challenges
let stateTime = 0;       // temps écoulé dans l'état courant
let clock = 0;           // horloge visuelle
let run = null;

const pointer = { x: 0, y: 0, down: false, touch: false, seen: false };
const held = new Map();  // code physique de la touche -> direction
const ui = { buttons: [], tx: 0, ty: 0, k: 1, focus: -1, press: null };

function setState(next) {
  state = next;
  stateTime = 0;
  ui.focus = -1;
  ui.press = null;
  ui.buttons = [];
  pointer.down = false;
}
function button(x, y, w, h, action, enabled = true) {
  const b = { x: ui.tx + x * ui.k, y: ui.ty + y * ui.k, w: w * ui.k, h: h * ui.k, action, enabled };
  ui.buttons.push(b);
  const over = !pointer.touch && pointer.seen && inside(b, pointer);
  return { hot: enabled && (over || ui.focus === ui.buttons.length - 1), focus: ui.focus === ui.buttons.length - 1 };
}
const inside = (b, p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
// Au doigt, un bouton proche (14 px d'écran) compte aussi : les cibles restent faciles à toucher.
function buttonAt(p) {
  const exact = ui.buttons.find(b => inside(b, p));
  if (exact || !pointer.touch) return exact;
  let best, bestDist = 14 / view.css;
  for (const b of ui.buttons) {
    const d = Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));
    if (d < bestDist) { bestDist = d; best = b; }
  }
  return best;
}
function activate(b) {
  // Courte protection : évite de choisir une carte par accident à l'ouverture.
  if (state === 'levelup' && stateTime < 0.35) return;
  if (b.enabled) b.action(); else audio.play('deny');
}

const DIRS = { arrowup: 'u', z: 'u', w: 'u', arrowdown: 'd', s: 'd', arrowleft: 'l', q: 'l', a: 'l', arrowright: 'r', d: 'r' };
const CODES = { KeyW: 'u', KeyA: 'l', KeyS: 'd', KeyD: 'r' };

window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  audio.unlock();
  const key = e.key.toLowerCase(), dir = DIRS[key] || CODES[e.code];
  if (dir) held.set(e.code, dir);
  if (dir || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
  if (e.repeat) return;

  if (key === 'm') { toggleMute(); return; }
  if (state === 'play') {
    if (e.code === 'Space') dash();
    else if (key === 'escape' || key === 'p') pauseGame();
    return;
  }
  if (state === 'levelup') {
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code) + 1 || ['Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code) + 1;
    if (n && stateTime >= 0.35) { chooseCard(n - 1); return; }
    if (key === 'r') { reroll(); return; }
  }
  if (state === 'reward') { if (key === 'enter' || key === 'escape' || e.code === 'Space') closeReward(); return; }
  if (key === 'escape' || (key === 'p' && state === 'pause')) {
    if (state === 'pause') resumeGame();
    else if (state !== 'hangar' && state !== 'levelup') goHangar();
    return;
  }
  // Navigation clavier dans tous les menus.
  if (key === 'enter' || e.code === 'Space') {
    const b = ui.buttons[ui.focus];
    if (b) activate(b);
    else if (state === 'hangar' && key === 'enter' && save.owned[save.ship]) launch();
  } else if (dir || e.code === 'Tab') {
    const back = dir === 'l' || dir === 'u' || (e.code === 'Tab' && e.shiftKey), n = ui.buttons.length;
    if (n) ui.focus = ui.focus < 0 ? (back ? n - 1 : 0) : (ui.focus + (back ? n - 1 : 1)) % n;
  }
});
window.addEventListener('keyup', e => held.delete(e.code));
for (const type of ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click']) {
  window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
}

function movePointer(e) {
  pointer.x = (e.clientX - view.left) / view.css;
  pointer.y = (e.clientY - view.top) / view.css;
  pointer.touch = e.pointerType === 'touch';
  pointer.seen = true;
}
canvas.addEventListener('pointermove', e => {
  if (!e.isPrimary) return;
  movePointer(e);
  if (state !== 'play' && !pointer.touch) ui.focus = -1;
});
canvas.addEventListener('pointerdown', e => {
  audio.unlock();
  // Un second doigt peut presser un bouton (dash) sans interrompre le pilotage.
  if (!e.isPrimary) {
    const second = buttonAt({ x: (e.clientX - view.left) / view.css, y: (e.clientY - view.top) / view.css });
    if (second && state === 'play') activate(second);
    return;
  }
  movePointer(e);
  canvas.setPointerCapture(e.pointerId);
  ui.press = buttonAt(pointer) || null;
  pointer.down = !ui.press && state === 'play';
});
canvas.addEventListener('pointerup', e => {
  if (!e.isPrimary) return;
  movePointer(e);
  pointer.down = false;
  // Les boutons sont reconstruits à chaque image : on compare leur position.
  const start = ui.press, end = buttonAt(pointer);
  ui.press = null;
  if (start && end && start.x === end.x && start.y === end.y) activate(end);
});
canvas.addEventListener('pointercancel', () => { pointer.down = false; ui.press = null; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('resize', resize);
if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
// Changement de densité d'écran (zoom, passage sur un autre moniteur).
(function watchDensity() {
  window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { resize(); watchDensity(); }, { once: true });
})();
window.addEventListener('blur', () => { held.clear(); pointer.down = false; pauseGame(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseGame();
  // Onglet masqué : on coupe tout le son, la boucle reprend au retour.
  if (audio.ac) (document.hidden ? audio.ac.suspend() : audio.ac.resume()).catch(() => {});
});
window.addEventListener('pagehide', bankRun);

function toggleMute() {
  save.muted = !save.muted;
  audio.setMuted(save.muted);
  persist();
}
// Si le son général est coupé (M), activer un canal le rétablit, l'autre restant coupé.
function toggleChannel(key) {
  if (save.muted) {
    save.muted = false;
    save.musicOff = key !== 'musicOff';
    save.sfxOff = key !== 'sfxOff';
  } else save[key] = !save[key];
  audio.setMuted(false);
  persist();
  audio.play('click');
}
function pauseGame() { if (state === 'play' && !run.over) setState('pause'); }
function resumeGame() { audio.play('click'); setState('play'); }
function goHangar() { audio.play('click'); run = null; setState('hangar'); }

/* ======================== 9. PARTIE : LOGIQUE ======================= */
function newRun(overdrive) {
  const ship = SHIPS[save.ship];
  const levels = {};
  CARDS.forEach(c => { levels[c.id] = 0; });
  run = {
    ship, levels, overload: 0, t: 0, wave: 1, kills: 0, credits: 0, banked: 0,
    level: 1, xp: 0, xpNeed: xpFor(1), pending: 0, cards: [],
    enemies: [], shots: [], orbs: [], gems: [], coins: [], parts: [], rings: [], numbers: [], bolts: [],
    overdrive, mult: overdrive ? 2 : 1, evo: {}, buffs: {}, chests: [], openChest: null, reward: null,
    eliteIndex: 0, beacon: null, beaconCd: 40, statKills: 0, toast: null, announced: new Set(CHALLENGES.filter(isComplete).map(c => c.id)),
    boss: null, over: null, overTime: 0, shake: 0, camX: 0, camY: 0, hurtFlash: 0, slow: 1, banner: null,
    spawn: { swarm: 0.4, hunter: 7, artillery: 4, tank: 3 },
    p: { x: 0, y: 0, vx: 0, vy: 0, ang: 0, hp: 1, max: 1, r: 15, inv: 1.5, fireCd: 0.3, fireMax: 0.3, volley: 0,
         dash: 0, dashCd: 0, dashX: 0, dashY: 0, shield: ship.id === 'titan', shieldCd: 0,
         droneAng: 0, auraCd: 0, thrust: 0, beamOn: 0, beamLen: 0, beamCd: 0, beamTick: 0, teslaCd: 0 }
  };
  recalc();
  run.p.hp = run.p.max;
  banner(overdrive ? 'OVERDRIVE' : 'VAGUE 1', overdrive ? 'ENNEMIS +40% | CRÉDITS x2' : 'SURVIVEZ 12 MINUTES', overdrive ? C.magenta : C.cyan);
}
// Courbe d'XP : quadratique au début, puis linéaire à partir du niveau 14 pour garder
// un rythme soutenu de montées de niveau en milieu de partie.
const XP_SOFT = 14;
const xpFor = level => {
  const n = Math.min(level, XP_SOFT) - 1;
  const m = Math.max(0, level - XP_SOFT);
  return Math.round(6 + n * 6 + n * n * 0.3 + m * XP_STEP + m * m * XP_CURVE);
};
// Montée en pression : 0 jusqu'à 3 min, maximale à partir de 6 min 30.
const surge = () => clamp((run.t - 180) / 210, 0, 1);

// Recalcule toutes les statistiques dérivées à partir des niveaux.
function recalc() {
  const p = run.p, L = run.levels, m = save.meta, s = run.ship;
  p.max = s.hp + m.hp * 15;
  p.power = (1 + m.dmg * 0.1) * (1 + run.overload * 0.06) * (run.buffs.power ? 1.75 : 1);
  p.dmg = s.dmg * p.power * (1 + L.pierce * 0.1);
  p.speed = 225 * s.speed * (1 + m.speed * 0.08) * (1 + L.speed * 0.08);
  p.magnet = 95 * (1 + m.magnet * 0.15) * (1 + L.magnet * 0.35) * (run.evo.drones ? 1.5 : 1);
  if (run.buffs.magnet) p.magnet = 1e5;
  p.xpGain = (1 + m.xp * 0.12) * (1 + L.magnet * 0.05);
  p.cooldown = s.cooldown * Math.pow(0.9, L.double) / (1 + L.rate * 0.15) / (run.buffs.rate ? 2 : 1);
  p.guns = s.guns + L.double;
  p.pierce = L.pierce;
  p.drones = m.drone + (L.drones ? L.drones + 1 : 0);
  p.orbit = run.evo.drones ? 128 : 92;
  p.auraR = L.aura ? auraRadius(L.aura) * (run.evo.aura ? 1.3 : 1) : 0;
}
function banner(title, sub, color) { run.banner = { title, sub, color, t: 0 }; }
function shake(power) { run.shake = Math.max(run.shake, reducedMotion ? power * 0.2 : power); }

/* --- Effets --- */
function particle(x, y, vx, vy, life, color, size = 2) {
  if (run.parts.length < MAX_PARTICLES) run.parts.push({ x, y, vx, vy, life, max: life, color, size, dead: false });
}
function explode(x, y, color, count, power) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU), v = rand(0.2, 1) * power;
    particle(x, y, Math.cos(a) * v, Math.sin(a) * v, rand(0.25, 0.7), i % 4 ? color : '#ffffff', rand(1.4, 3));
  }
}
function ring(x, y, radius, color, life = 0.4) { if (run.rings.length < 60) run.rings.push({ x, y, radius, color, life, max: life, dead: false }); }
function number(x, y, value, crit, color = '#ff7a72') {
  if (run.numbers.length > 70) { if (!crit) return; run.numbers.shift(); }
  run.numbers.push({ x: x + rand(-10, 10), y: y - 12, t: 0, crit, color, str: `${crit ? 'CRIT ' : ''}-${Math.round(value)}` });
}

/* --- Grille spatiale : collisions rapides --- */
const CELL = 80;
let grid = new Map();
const cellKey = (cx, cy) => cx * 100003 + cy;
function buildGrid() {
  if (grid.size > 3000) grid = new Map();
  for (const list of grid.values()) list.length = 0;
  for (const e of run.enemies) {
    const k = cellKey(Math.floor(e.x / CELL), Math.floor(e.y / CELL));
    let list = grid.get(k);
    if (!list) grid.set(k, list = []);
    list.push(e);
  }
}
// Appelle fn pour chaque ennemi vivant touchant le disque ; fn renvoie true pour arrêter.
function eachNear(x, y, r, fn) {
  const reach = r + 54;   // rayon du plus gros ennemi (élite)
  const x0 = Math.floor((x - reach) / CELL), x1 = Math.floor((x + reach) / CELL);
  const y0 = Math.floor((y - reach) / CELL), y1 = Math.floor((y + reach) / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const list = grid.get(cellKey(cx, cy));
    if (!list) continue;
    for (const e of list) {
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y, rr = r + e.r;
      if (dx * dx + dy * dy < rr * rr && fn(e)) return;
    }
  }
}

/* --- Apparition des ennemis --- */
const spawnRadius = () => Math.min(Math.hypot(view.w, view.h) / 2, 950) + 50;
const threat = () => run.t / 60;   // minutes écoulées
function spawnEnemy(type, x, y) {
  if (run.enemies.length >= MAX_ENEMIES) return;
  const d = ENEMIES[type], k = 1 + threat() * 0.11 + Math.pow(threat() / 12, 2) * 0.9;
  const od = run.overdrive ? OVERDRIVE : 1, hp = d.hp * k * (1 + surge() * SURGE_HP) * od;
  run.enemies.push({ type, x, y, vx: 0, vy: 0, r: d.r, hp, max: hp, ang: rand(0, TAU), speed: d.speed * (1 + threat() * 0.018) * rand(0.93, 1.07) * od,
    flash: 0, stun: 0, droneCd: 0, cd: rand(1.5, 3), burst: 0, charge: 0, side: Math.random() < 0.5 ? -1 : 1, dead: false });
}
function spawnGroup(type, count, angle = rand(0, TAU)) {
  const R = spawnRadius(), p = run.p;
  const cx = p.x + Math.cos(angle) * R, cy = p.y + Math.sin(angle) * R;
  for (let i = 0; i < count; i++) {
    let along = 0, across = 0;
    if (type === 'hunter') { const rank = Math.ceil(i / 2); along = rank * 34; across = rank * 32 * (i % 2 ? 1 : -1); }  // formation en V
    else if (type === 'swarm') { const a = i * 2.4, r = Math.sqrt(i) * 24; along = Math.cos(a) * r + 60; across = Math.sin(a) * r; }
    else { along = rand(0, 60); across = (i - (count - 1) / 2) * 90; }
    spawnEnemy(type, cx + Math.cos(angle) * along - Math.sin(angle) * across, cy + Math.sin(angle) * along + Math.cos(angle) * across);
  }
}
function spawnRing(type, count) {
  const R = spawnRadius();
  for (let i = 0; i < count; i++) { const a = i / count * TAU; spawnEnemy(type, run.p.x + Math.cos(a) * R, run.p.y + Math.sin(a) * R); }
}
function spawnElite() {
  const def = ELITES[run.eliteIndex++], d = ENEMIES[def.type], a = rand(0, TAU), R = spawnRadius(), od = run.overdrive ? OVERDRIVE : 1;
  run.enemies.push({ type: def.type, elite: def.name, x: run.p.x + Math.cos(a) * R, y: run.p.y + Math.sin(a) * R, vx: 0, vy: 0, r: 48,
    hp: def.hp * od, max: def.hp * od, ang: 0, speed: Math.max(95, Math.min(150, d.speed)) * od,
    flash: 0, stun: 0, droneCd: 0, cd: 2, burst: 0, charge: 0, side: 1, powerCd: 4, dead: false });
  banner('ÉLITE DORÉ', def.name, C.gold);
  audio.play('elite');
  shake(8);
}
function director(dt) {
  if (run.boss) return;
  if (run.t >= RUN_TIME) { startBoss(); return; }
  const w = Math.min(WAVES, Math.floor(run.t / WAVE_TIME) + 1);
  if (w !== run.wave) {
    run.wave = w;
    audio.play('wave');
    banner(`VAGUE ${w}`, w === WAVES ? "L'OMEGA CORE APPROCHE" : w % 3 === 0 ? 'ENCERCLEMENT !' : "L'ESSAIM SE RENFORCE", w === WAVES ? C.magenta : C.cyan);
    if (w % 3 === 0) spawnRing(w >= 6 ? 'hunter' : 'swarm', 18 + w * 3);
  }
  if (run.eliteIndex < ELITES.length && run.t >= (run.eliteIndex + 1) * ELITE_EVERY) spawnElite();
  const s = run.spawn, calm = run.enemies.length < 6 ? 2.5 : 1;   // relance si l'arène est vide
  const rate = 1 + surge() * SURGE_RATE;
  s.swarm -= dt * calm * rate; s.hunter -= dt * calm * rate;
  if (s.swarm <= 0) { spawnGroup('swarm', randInt(7, 9) + Math.floor(w * 1.8)); s.swarm = Math.max(1.9, 5.2 - w * 0.36); }
  if (s.hunter <= 0) { spawnGroup('hunter', Math.min(9, 3 + Math.floor(w * 0.6))); s.hunter = Math.max(2.3, 7 - w * 0.5); }
  if (w >= 2) { s.artillery -= dt * rate; if (s.artillery <= 0) { spawnGroup('artillery', 1 + Math.floor(w / 4)); s.artillery = Math.max(4.5, 12 - w * 0.75); } }
  if (w >= 3) { s.tank -= dt * rate; if (s.tank <= 0) { spawnGroup('tank', 1 + Math.floor(w / 4)); s.tank = Math.max(5, 14 - w * 0.9); } }
}

/* --- Dégâts --- */
function rollDamage(base) {
  const crit = Math.random() < 0.1;
  return { value: base * rand(0.9, 1.1) * (crit ? 2.5 : 1), crit };
}
function hurtEnemy(e, value, crit, quiet) {
  if (e.dead) return;
  e.hp -= value;
  e.flash = 0.08;
  if (!quiet || crit) number(e.x, e.y - e.r, value, crit);
  if (e.hp <= 0) killEnemy(e); else if (!quiet) audio.play('hit', 0.05);
}
function killEnemy(e) {
  const d = ENEMIES[e.type], big = e.type === 'tank';
  e.dead = true;
  run.kills++;
  if (e.elite) killElite(e);
  explode(e.x, e.y, d.color, big ? 34 : e.type === 'swarm' ? 7 : 14, big ? 420 : 260);
  ring(e.x, e.y, e.r * (big ? 3.4 : 2.2), d.color, big ? 0.5 : 0.3);
  audio.play(big ? 'bigKill' : 'kill', 0.045);
  if (big) {
    shake(7);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + e.ang; orb(e.x, e.y, a, 165, 14, C.violet, 1.5); }
  }
  dropGem(e.x, e.y, d.xp);
  if (Math.random() < d.coin) dropCoin(e.x, e.y, Math.round(d.coinVal * (1 + run.wave * 0.05)));
}
function killElite(e) {
  save.stats.elites++;
  explode(e.x, e.y, C.gold, 90, 640);
  for (let i = 1; i < 4; i++) ring(e.x, e.y, i * 110, C.gold, 0.4 + i * 0.15);
  shake(16);
  audio.play('bigKill');
  for (let i = 0; i < 6; i++) dropCoin(e.x, e.y, 10);
  dropGem(e.x, e.y, 30);
  run.chests.push({ x: e.x, y: e.y, t: 0, dead: false });
  banner('ÉLITE ABATTU', 'RÉCUPÉREZ LE COFFRE NÉON', C.gold);
}
function dropGem(x, y, value) {
  if (run.gems.length >= MAX_GEMS) { const g = pick(run.gems); g.value += value; return; }
  run.gems.push({ x, y, value, vx: rand(-50, 50), vy: rand(-50, 50), pull: 0, dead: false });
}
function dropCoin(x, y, value) {
  value *= run.mult;
  run.coins.push({ x, y, value, vx: rand(-80, 80), vy: rand(-80, 80), pull: 0, dead: false });
}
function hurtPlayer(value) {
  const p = run.p;
  if (p.inv > 0 || p.dash > 0 || run.over) return;
  if (p.shield) {
    p.shield = false; p.shieldCd = 15; p.inv = 0.8;
    ring(p.x, p.y, 110, C.gold, 0.5); explode(p.x, p.y, C.gold, 24, 320); audio.play('shield'); shake(5);
    return;
  }
  p.hp -= value;
  p.inv = 0.5;
  run.hurtFlash = 1;
  shake(9);
  number(p.x, p.y - 30, value, false, '#ff3355');
  explode(p.x, p.y, C.red, 10, 240);
  audio.play('hurt');
  if (p.hp <= 0) {
    p.hp = 0;
    run.over = 'lose';
    run.slow = 0.35;
    explode(p.x, p.y, run.ship.glow, 90, 620); explode(p.x, p.y, C.orange, 50, 420);
    ring(p.x, p.y, 260, run.ship.glow, 0.9);
    shake(24);
    audio.play('bigKill'); audio.play('lose');
  }
}

/* --- Joueur --- */
function dash() {
  if (!run || state !== 'play' || run.over || run.ship.id !== 'viper' || run.p.dashCd > 0) return;
  const p = run.p, m = moveInput();
  const a = m.x || m.y ? Math.atan2(m.y, m.x) : p.ang - Math.PI / 2;
  p.dashX = Math.cos(a); p.dashY = Math.sin(a);
  p.dash = 0.2; p.dashCd = 3; p.inv = Math.max(p.inv, 0.35);
  ring(p.x, p.y, 70, C.cyan, 0.3);
  audio.play('dash');
}
function moveInput() {
  let x = 0, y = 0;
  const d = new Set(held.values());
  if (d.has('l')) x--; if (d.has('r')) x++; if (d.has('u')) y--; if (d.has('d')) y++;
  if (x || y) { const n = Math.hypot(x, y); return { x: x / n, y: y / n }; }
  if (pointer.down || (save.follow && pointer.seen && !pointer.touch)) {
    const dx = pointer.x - view.w / 2 + run.camX, dy = pointer.y - view.h / 2 + run.camY, n = Math.hypot(dx, dy);
    if (n > 24) { const k = Math.min(1, n / 110); return { x: dx / n * k, y: dy / n * k }; }
  }
  return { x: 0, y: 0 };
}
function nearestTarget() {
  const p = run.p, hw = view.w / 2 + 20, hh = view.h / 2 + 20;
  let best = null, bd = 760;
  for (const e of run.enemies) {
    const dx = e.x - p.x, dy = e.y - p.y;
    if (Math.abs(dx - run.camX) > hw || Math.abs(dy - run.camY) > hh) continue;
    const d = Math.hypot(dx, dy) - e.r;
    if (d < bd) { bd = d; best = e; }
  }
  if (run.boss && run.boss.intro <= 0 && !run.boss.dying) {
    for (const t of [run.boss, ...run.boss.drones]) {
      const d = Math.hypot(t.x - p.x, t.y - p.y) - t.r;
      if (!t.dead && d < bd) { bd = d; best = t; }
    }
  }
  return best;
}
function shoot(angle, side, scale) {
  const p = run.p, titan = run.ship.id === 'titan', v = titan ? 640 : 920;
  const nx = Math.cos(angle), ny = Math.sin(angle);
  run.shots.push({ x: p.x + nx * 34 - ny * side, y: p.y + ny * 34 + nx * side, vx: nx * v, vy: ny * v, ang: angle,
    r: titan ? 9 : 6, dmg: p.dmg * scale, pierce: p.pierce, hits: [], life: titan ? 1.25 : 0.9, splash: titan ? 62 : 0, dead: false });
}
function updatePlayer(dt) {
  const p = run.p, m = moveInput();
  p.inv -= dt; p.dashCd -= dt;
  if (run.ship.id === 'titan' && !p.shield) { p.shieldCd -= dt; if (p.shieldCd <= 0) { p.shield = true; ring(p.x, p.y, 60, C.gold); audio.play('select'); } }
  if (p.dash > 0) {
    p.dash -= dt;
    p.vx = p.dashX * 1150; p.vy = p.dashY * 1150;
    particle(p.x + rand(-14, 14), p.y + rand(-14, 14), -p.vx * 0.15, -p.vy * 0.15, 0.35, C.cyan, 4);
  } else {
    const k = 1 - Math.exp(-dt * 11);
    p.vx += (m.x * p.speed - p.vx) * k; p.vy += (m.y * p.speed - p.vy) * k;
  }
  p.x += p.vx * dt; p.y += p.vy * dt;
  p.thrust = lerp(p.thrust, Math.min(1, Math.hypot(p.vx, p.vy) / p.speed), 1 - Math.exp(-dt * 8));

  const target = nearestTarget();
  let face = p.ang;
  if (target) {
    // Anticipation : on vise la position future de la cible.
    const lead = Math.min(0.45, Math.hypot(target.x - p.x, target.y - p.y) / 920);
    const aim = Math.atan2(target.y + (target.vy || 0) * lead - p.y, target.x + (target.vx || 0) * lead - p.x);
    face = aim + Math.PI / 2;
    p.fireCd -= dt;
    if (run.evo.double) p.fireCd = 0;
    else if (p.fireCd <= 0) {
      const fan = run.ship.id === 'falcon' && ++p.volley % 4 === 0;
      for (let i = 0; i < p.guns; i++) { const o = i - (p.guns - 1) / 2; shoot(aim + o * 0.04, o * 13, 1); }
      if (fan) for (const a of [-0.6, -0.4, -0.2, 0.2, 0.4, 0.6]) shoot(aim + a, 0, 0.7);
      p.fireCd = p.fireMax = p.cooldown;
      audio.play(run.ship.id, 0.07);
    }
  } else {
    p.fireCd = Math.max(0, p.fireCd - dt);
    if (m.x || m.y) face = Math.atan2(m.y, m.x) + Math.PI / 2;
  }
  p.ang += angleDiff(p.ang, face) * (1 - Math.exp(-dt * 14));

  if (run.evo.double) updatePlasma(dt, Boolean(target));

  // Drones orbitaux
  if (p.drones) {
    const lvl = Math.max(1, run.levels.drones), dmg = droneDamage(lvl) * p.power;
    p.droneAng = (p.droneAng + dt * 2.3 * Math.pow(1.15, lvl - 1)) % TAU;
    for (let i = 0; i < p.drones; i++) {
      const pos = dronePos(i);
      eachNear(pos.x, pos.y, 17, e => {
        if (e.droneCd > 0) return;
        e.droneCd = 0.35;
        const d = rollDamage(dmg);
        explode(pos.x, pos.y, C.cyan, 3, 160);
        hurtEnemy(e, d.value, d.crit);
      });
      if (run.boss) bossHit(pos.x, pos.y, 17, dmg * dt * 3, false, true);
    }
    if (run.evo.drones) updateTesla(dt, dmg);
  }
  // Aura électrique : une impulsion toutes les 0,5 s
  if (run.levels.aura) {
    p.auraCd -= dt;
    if (p.auraCd <= 0) {
      p.auraCd = 0.5;
      const lvl = run.levels.aura, dmg = auraDps(lvl) * p.power * 0.5;
      eachNear(p.x, p.y, p.auraR, e => {
        if (!e.elite && Math.random() * 100 < auraStun(lvl) * 0.5) e.stun = 0.45;
        if (run.bolts.length < 14) run.bolts.push({ x0: p.x, y0: p.y, x1: e.x, y1: e.y, t: 0.14 });
        hurtEnemy(e, dmg, false, true);
      });
      if (run.boss) bossHit(p.x, p.y, p.auraR, dmg, false, true);
      if (run.evo.aura) stormStrikes(dmg * 3);
    }
  }
}
// Fusion CANON + CADENCE : faisceau qui touche tout ce qu'il traverse, dix fois par seconde.
function updatePlasma(dt, firing) {
  const p = run.p, a = p.ang - Math.PI / 2, nx = Math.cos(a), ny = Math.sin(a);
  p.beamOn = clamp(p.beamOn + (firing ? dt : -dt) * 8, 0, 1);
  p.beamCd -= dt;
  if (!firing || p.beamCd > 0) return;
  p.beamCd = 0.1;
  p.beamTick++;
  audio.play('beam', 0.18);
  const base = p.dmg * p.guns / p.cooldown * 0.1 * 0.75, quiet = p.beamTick % 3 !== 0;
  let len = 760;
  if (run.boss) {
    const d = rollDamage(base);
    for (let k = 36; k < len; k += 14) {
      if (bossHit(p.x + nx * k, p.y + ny * k, 12, d.value, d.crit, false)) { len = k; explode(p.x + nx * k, p.y + ny * k, C.pink, 3, 240); break; }
    }
  }
  for (const e of run.enemies) {
    const dx = e.x - p.x, dy = e.y - p.y, along = dx * nx + dy * ny;
    if (e.dead || along < 0 || along > len + e.r || Math.abs(dy * nx - dx * ny) > e.r + 15) continue;
    const d = rollDamage(base);
    particle(e.x, e.y, nx * 200 + rand(-120, 120), ny * 200 + rand(-120, 120), 0.25, C.pink, 2.5);
    hurtEnemy(e, d.value, d.crit, quiet);
  }
  p.beamLen = len;
}
// Fusion DRONES + AIMANT : l'orbite entière devient une arme.
function updateTesla(dt, dmg) {
  const p = run.p;
  p.teslaCd -= dt;
  if (p.teslaCd > 0) return;
  p.teslaCd = 0.25;
  eachNear(p.x, p.y, p.orbit + 22, e => {
    if (Math.hypot(e.x - p.x, e.y - p.y) + e.r < p.orbit - 22) return;
    if (!e.elite) e.stun = Math.max(e.stun, 0.12);
    hurtEnemy(e, dmg * 0.45, false, true);
    audio.play('zap', 0.12);
  });
  if (run.boss) bossHit(p.x, p.y, p.orbit + 10, dmg * 0.45, false, true);
}
// Fusion AURA + PROPULSEURS : la foudre frappe des cibles au hasard à l'écran.
function stormStrikes(dmg) {
  const p = run.p, hw = view.w / 2, hh = view.h / 2;
  const seen = run.enemies.filter(e => !e.dead && Math.abs(e.x - p.x - run.camX) < hw && Math.abs(e.y - p.y - run.camY) < hh);
  const strike = (x, y) => { run.bolts.push({ x0: x + rand(-50, 50), y0: y - 280, x1: x, y1: y, t: 0.18 }); ring(x, y, 46, C.violet, 0.25); audio.play('zap', 0.1); };
  for (let i = 0; i < 6 && seen.length; i++) {
    const e = seen.splice(randInt(0, seen.length - 1), 1)[0];
    strike(e.x, e.y);
    hurtEnemy(e, dmg, false, false);
  }
  const b = run.boss;
  if (b && bossHit(b.x, b.y, 10, dmg * 2, false, true)) strike(b.x, b.y);
}
function dronePos(i) {
  const p = run.p, a = p.droneAng + i / p.drones * TAU;
  return { x: p.x + Math.cos(a) * p.orbit, y: p.y + Math.sin(a) * p.orbit, a };
}

/* --- Ennemis --- */
function updateEnemies(dt) {
  const p = run.p, far = spawnRadius() + 380;
  for (const e of run.enemies) {
    e.flash -= dt; e.droneCd -= dt;
    let dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1;
    if (dist > far) {   // trop loin : réapparaît devant le joueur
      const a = Math.atan2(p.vy, p.vx) + rand(-1, 1), R = spawnRadius();
      e.x = p.x + Math.cos(a) * R; e.y = p.y + Math.sin(a) * R;
      dx = p.x - e.x; dy = p.y - e.y; dist = R;
    }
    if (e.stun > 0) { e.stun -= dt; e.vx = e.vy = 0; }
    else {
      const nx = dx / dist, ny = dy / dist;
      let tx = nx, ty = ny, sp = e.speed * (run.buffs.stasis ? 0.45 : 1), turn = 5;
      if (e.elite) elitePower(e, dt);
      if (e.type === 'hunter') {
        e.cd -= dt;
        if (e.charge > 0) { e.charge -= dt; sp *= 1.85; turn = 0.5; }
        else if (e.cd <= 0 && dist < 300) { e.charge = 0.65; e.cd = 3; }
        e.ang = Math.atan2(e.vy, e.vx) + Math.PI / 2;
      } else if (e.type === 'swarm') {
        const wob = Math.sin(run.t * 3 + e.side * 2 + e.max) * 0.35;
        tx = nx - ny * wob; ty = ny + nx * wob;
        e.ang = Math.sin(run.t * 5 + e.max) * 0.3;
      } else if (e.type === 'tank') { e.ang += dt * 0.5; turn = 2; }
      else {
        e.ang += dt * 1.2;
        const push = dist > 400 ? 1 : dist < 290 ? -1 : 0;
        tx = nx * push - ny * e.side * 0.6; ty = ny * push + nx * e.side * 0.6;
        e.cd -= dt;
        if (e.cd <= 0 && dist < 620) {
          orb(e.x, e.y, Math.atan2(dy, dx) + rand(-0.06, 0.06), 215, ENEMIES.artillery.dmg * (1 + run.wave * 0.06) * (1 + surge() * SURGE_DMG), C.red, 5);
          audio.play('enemyShot', 0.08);
          e.burst++;
          if (e.burst >= 3) { e.burst = 0; e.cd = rand(2.8, 3.8); } else e.cd = 0.17;
        }
      }
      const k = 1 - Math.exp(-dt * turn);
      e.vx += (tx * sp - e.vx) * k; e.vy += (ty * sp - e.vy) * k;
    }
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (dist < e.r + p.r) hurtPlayer(ENEMIES[e.type].dmg * (e.elite ? 1.5 : 1) * (1 + run.wave * 0.06) * (1 + surge() * SURGE_DMG));
  }
  buildGrid();
  // Séparation douce entre ennemis pour éviter les superpositions.
  for (const e of run.enemies) {
    const list = grid.get(cellKey(Math.floor(e.x / CELL), Math.floor(e.y / CELL)));
    for (let i = 0, n = Math.min(list ? list.length : 0, 10); i < n; i++) {
      const o = list[i];
      if (o === e) continue;
      const dx = e.x - o.x, dy = e.y - o.y, min = (e.r + o.r) * 0.95, d2 = dx * dx + dy * dy;
      if (d2 < min * min && d2 > 0.01) {
        const d = Math.sqrt(d2), f = (min - d) / d * 0.12 * (o.r / e.r);
        e.x += dx * f; e.y += dy * f;
      }
    }
  }
}
// Attaque spéciale des élites : couronne d'orbes, et renforts pour la Reine.
function elitePower(e, dt) {
  e.powerCd -= dt;
  if (e.powerCd > 0) return;
  e.powerCd = 4.5;
  const n = 12, o = rand(0, TAU);
  for (let i = 0; i < n; i++) orb(e.x, e.y, o + i / n * TAU, 170, 16 * (1 + run.wave * 0.06), C.gold, 4);
  if (e.type === 'swarm') for (let i = 0; i < 7; i++) spawnEnemy('swarm', e.x + rand(-60, 60), e.y + rand(-60, 60));
  ring(e.x, e.y, 110, C.gold, 0.4);
  audio.play('enemyShot', 0.08);
}
function orb(x, y, angle, speed, dmg, color, life) {
  if (run.orbs.length < 420) run.orbs.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, dmg, color, life, dead: false });
}
function updateProjectiles(dt) {
  const p = run.p;
  for (const s of run.shots) {
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    if (s.life <= 0) { s.dead = true; continue; }
    eachNear(s.x, s.y, s.r, e => {
      if (s.hits.includes(e)) return false;
      s.hits.push(e);
      const d = rollDamage(s.dmg);
      particle(s.x, s.y, -s.vx * 0.15 + rand(-90, 90), -s.vy * 0.15 + rand(-90, 90), 0.2, run.ship.glow, 2);
      hurtEnemy(e, d.value, d.crit);
      if (s.splash) splash(s, e);
      if (s.hits.length > s.pierce) s.dead = true;
      return s.dead;
    });
    if (!s.dead && run.boss) {
      const d = rollDamage(s.dmg);
      if (bossHit(s.x, s.y, s.r, d.value, d.crit, false)) {
        s.dead = true;
        explode(s.x, s.y, run.ship.glow, 2, 170);
      }
    }
  }
  for (const o of run.orbs) {
    o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt;
    const dx = o.x - p.x, dy = o.y - p.y, r = p.r + 6;
    if (o.life <= 0) o.dead = true;
    else if (dx * dx + dy * dy < r * r && p.dash <= 0) { o.dead = true; hurtPlayer(o.dmg); }
  }
}
function splash(s, source) {
  ring(s.x, s.y, s.splash, C.orange, 0.22);
  eachNear(s.x, s.y, s.splash, e => { if (e !== source) hurtEnemy(e, s.dmg * 0.5, false, true); });
}

/* --- Butin --- */
function updateLoot(dt) {
  const p = run.p;
  const pullIn = (item, onTake) => {
    const dx = p.x - item.x, dy = p.y - item.y, d = Math.hypot(dx, dy) || 1;
    if (d < p.magnet || item.pull) {
      item.pull = Math.min(1100, item.pull + 1500 * dt + 4);
      const v = item.pull + p.speed * 0.4;
      item.vx = dx / d * v; item.vy = dy / d * v;
    } else { const f = Math.exp(-dt * 4); item.vx *= f; item.vy *= f; }
    item.x += item.vx * dt; item.y += item.vy * dt;
    if (d < 26) { item.dead = true; onTake(item); }
  };
  for (const g of run.gems) {
    // Une gemme oubliée finit par revenir d'elle-même : l'XP suit les éliminations.
    g.age = (g.age || 0) + dt;
    if (g.age > GEM_RECALL && !g.pull) g.pull = 1;
    pullIn(g, takeGem);
  }
  for (const c of run.coins) pullIn(c, takeCoin);
  for (const c of run.chests) {
    c.t += dt;
    if (Math.random() < dt * 14) particle(c.x + rand(-26, 26), c.y + rand(-10, 16), rand(-15, 15), rand(-130, -50), 0.7, C.gold, 2.5);
    if (c.t > 0.5 && Math.hypot(c.x - p.x, c.y - p.y) < 58) { c.dead = true; run.openChest = c; }
  }
}
function takeGem(g) {
  run.xp += g.value * run.p.xpGain;
  audio.play('gem', 0.05);
  while (run.xp >= run.xpNeed) {
    run.xp -= run.xpNeed;
    run.level++;
    run.pending++;
    run.xpNeed = xpFor(run.level);
  }
}
function takeCoin(c) { run.credits += c.value; audio.play('coin', 0.07); }

/* --- Montée de niveau --- */
function openLevelUp() {
  // Une fusion prête se déclenche d'office, avant le choix des cartes.
  const evo = readyEvolution();
  if (evo) { openReward('fusion', [evolve(evo)], 0); return; }
  run.pending--;
  drawCards();
  audio.play('level');
  ring(run.p.x, run.p.y, 200, C.cyan, 0.6);
  setState('levelup');
}
const isMaxed = card => run.levels[card.id] >= card.max;
function drawCards() {
  const pool = CARDS.map(card => {
    let weight = RARITY[card.rarity].weight;
    if (card.id === 'repair') weight = run.p.hp / run.p.max < 0.5 ? 16 : run.p.hp / run.p.max < 0.95 ? 6 : 0.5;
    // Coup de pouce vers le passif qui manque à une arme déjà avancée.
    if (EVOLUTIONS.some(v => v.passive === card.id && run.levels[v.weapon] >= 3 && !run.levels[card.id])) weight *= 2;
    if (isMaxed(card)) weight = 1;
    return { card, weight };
  });
  run.cards = [];
  while (run.cards.length < 3) {
    let roll = Math.random() * pool.reduce((sum, c) => sum + c.weight, 0), i = 0;
    while (i < pool.length - 1 && (roll -= pool[i].weight) > 0) i++;
    run.cards.push(pool.splice(i, 1)[0].card);
  }
}
function chooseCard(i) {
  const card = run.cards[i];
  if (!card) return;
  applyCard(card);
  run.p.inv = Math.max(run.p.inv, 0.7);
  audio.play('select');
  if (run.pending > 0) openLevelUp(); else setState('play');
}
// Applique une carte et renvoie sa fiche pour l'écran de coffre.
function applyCard(card) {
  const maxed = isMaxed(card), rar = RARITY[card.rarity];
  const item = { icon: card.icon, color: rar.color, name: card.name, sub: maxed ? '+6% DÉGÂTS GLOBAUX' : card.bonus(run.levels[card.id] + 1).split(' | ')[0] };
  if (card.id === 'repair') { run.p.hp = Math.min(run.p.max, run.p.hp + run.p.max * 0.3); run.levels.repair++; }
  else if (maxed) run.overload++;
  else { run.levels[card.id]++; item.level = `NIVEAU ${run.levels[card.id]}`; }
  recalc();
  return item;
}

/* --- Fusions, coffres et récompenses --- */
const readyEvolution = () => EVOLUTIONS.find(v => !run.evo[v.weapon] && run.levels[v.weapon] >= EVO_LEVEL && run.levels[v.passive] > 0);
function evolve(evo) {
  run.evo[evo.weapon] = true;
  recalc();
  return { icon: evo.icon, color: evo.color, name: evo.name, sub: evo.desc, level: 'ARME ULTIME', evo: true };
}
function takeChest() {
  run.openChest = null;
  const roll = Math.random(), items = [], evo = readyEvolution();
  if (evo) items.push(evolve(evo));
  const count = Math.max(items.length, roll < 0.5 ? 1 : roll < 0.83 ? 2 : 3);
  while (items.length < count) {
    const pool = CARDS.filter(c => c.id === 'repair' ? run.p.hp < run.p.max * 0.7 : !isMaxed(c));
    items.push(applyCard(pick(pool.length ? pool : CARDS.filter(c => c.id !== 'repair'))));
  }
  const credits = (50 + run.eliteIndex * 25) * run.mult;
  run.credits += credits;
  openReward('chest', items, credits);
}
// Les gains sont déjà acquis à l'ouverture : l'écran ne fait que les révéler.
function openReward(kind, items, credits) {
  run.reward = { kind, items, credits, opened: false, sparks: [] };
  audio.play('drum');
  setState('reward');
}
const REWARD_OPEN = 0.95;
function updateReward(dt) {
  const w = run.reward;
  if (!w.opened && stateTime >= REWARD_OPEN) {
    w.opened = true;
    audio.play('chest');
    const colors = [C.gold, C.cyan, C.pink, C.emerald, '#ffffff'], n = reducedMotion ? 30 : 150;
    for (let i = 0; i < n; i++) {
      const a = rand(-Math.PI, 0), v = rand(150, 780);
      w.sparks.push({ x: 672, y: 300, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.8, 2), color: pick(colors), size: rand(2, 5) });
    }
  }
  for (const q of w.sparks) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 620 * dt; q.vx *= 1 - dt; q.life -= dt; }
  w.sparks = w.sparks.filter(q => q.life > 0);
}
// Premier appui : ouvre tout de suite ; second appui : reprend la partie.
function closeReward() {
  if (stateTime < 0.35) return;
  if (!run.reward.opened) { stateTime = REWARD_OPEN; return; }
  if (stateTime < REWARD_OPEN + 0.6) return;
  audio.play('select');
  leaveReward();
}
function leaveReward() {
  run.reward = null;
  run.p.inv = Math.max(run.p.inv, 0.9);
  if (run.pending > 0) openLevelUp(); else setState('play');
}

/* --- Balises de piratage et bonus temporaires --- */
function updateEvents(dt) {
  for (const id of Object.keys(run.buffs)) {
    run.buffs[id] -= dt;
    if (run.buffs[id] <= 0) { delete run.buffs[id]; recalc(); }
  }
  const p = run.p, b = run.beacon;
  if (!b) {
    if (run.boss || run.t > RUN_TIME - 30) return;
    run.beaconCd -= dt;
    if (run.beaconCd > 0) return;
    const a = rand(0, TAU), d = rand(750, 1000);
    run.beacon = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, progress: 0, life: BEACON_LIFE, inside: false };
    banner('BALISE DÉTECTÉE', `TENEZ LA ZONE ${HACK_TIME} SECONDES`, C.emerald);
    audio.play('hacked');
    return;
  }
  b.inside = Math.hypot(b.x - p.x, b.y - p.y) < HACK_RADIUS;
  if (b.inside) { b.progress += dt; audio.play('hack', 0.9); }
  else { b.progress = Math.max(0, b.progress - dt * 0.5); b.life -= dt; }
  if (b.progress >= HACK_TIME) {
    const id = pick(Object.keys(BUFFS));
    run.buffs[id] = BUFF_TIME;
    save.stats.beacons++;
    recalc();
    explode(b.x, b.y, C.emerald, 60, 560); ring(b.x, b.y, 320, C.emerald, 0.8); shake(8);
    banner(BUFFS[id].name, `BONUS ACTIF ${BUFF_TIME} SECONDES`, BUFFS[id].color);
    audio.play('hacked');
  }
  if (b.progress >= HACK_TIME || b.life <= 0 || run.boss) { run.beacon = null; run.beaconCd = 45; }
}

/* --- Statistiques et défis --- */
function trackStats() {
  const st = save.stats;
  st.kills += run.kills - run.statKills;
  run.statKills = run.kills;
  st.bestTime = Math.max(st.bestTime, Math.floor(run.t));
  st.bestLevel = Math.max(st.bestLevel, run.level);
  st.bestFusions = Math.max(st.bestFusions, Object.keys(run.evo).length);
  for (const c of CHALLENGES) {
    if (run.announced.has(c.id) || !isComplete(c)) continue;
    run.announced.add(c.id);
    run.toast = { text: `DÉFI RÉUSSI : ${c.name}`, t: 0 };
    audio.play('buy');
  }
}
function claimChallenge(c) {
  if (save.claimed[c.id] || !isComplete(c)) return;
  save.claimed[c.id] = true;
  save.credits += c.reward;
  audio.play('chest');
  persist();
}
function reroll() {
  if (run.credits < REROLL_COST) { audio.play('deny'); return; }
  run.credits -= REROLL_COST;
  audio.play('buy');
  drawCards();
}

/* --- Fin de partie --- */
function earned() {
  return run.credits + (Math.floor(run.kills / 10) + (run.over === 'win' ? VICTORY_BONUS + BOSS_BONUS : 0)) * run.mult;
}
// Verse en banque la différence depuis le dernier versement : appelable plusieurs fois.
function bankRun() {
  if (!run) return;
  trackStats();
  const total = earned();
  save.credits = Math.max(0, save.credits + total - run.banked);
  run.banked = total;
  persist();
}
function finishRun() {
  if (!run.over) run.over = 'quit';
  bankRun();
  if (run.over === 'win') audio.play('win');
  setState('end');
}
function launch(overdrive = false) {
  audio.unlock();
  audio.play('select');
  newRun(overdrive);
  setState('play');
}

function update(dt) {
  if (run.over) {
    run.overTime += dt;
    if (run.overTime > (run.over === 'win' ? 4.2 : 1.9)) { finishRun(); return; }
    run.slow = lerp(run.slow, 1, dt * 0.8);
    dt *= run.slow;
  } else run.t += dt;

  if (run.over !== 'lose') updatePlayer(dt);
  if (!run.over) { director(dt); updateEvents(dt); }
  updateEnemies(dt);
  updateProjectiles(dt);
  if (run.boss) updateBoss(dt);
  updateCamera(dt);
  updateLoot(dt);
  updateEffects(dt);
  for (const list of [run.enemies, run.shots, run.orbs, run.gems, run.coins, run.chests, run.parts, run.rings]) sweep(list);
  trackStats();
  if (run.over) return;
  if (run.openChest) takeChest(); else if (run.pending > 0) openLevelUp();
}
// Pendant le boss, la caméra se décale vers lui pour garder le combat lisible.
function updateCamera(dt) {
  const b = run.boss, p = run.p, k = 1 - Math.exp(-dt * 2);
  const tx = b && !b.dead ? clamp((b.x - p.x) * 0.5, -230, 230) : 0, ty = b && !b.dead ? clamp((b.y - p.y) * 0.5, -165, 165) : 0;
  run.camX += (tx - run.camX) * k;
  run.camY += (ty - run.camY) * k;
}
function updateEffects(dt) {
  const drag = Math.exp(-dt * 3);
  for (const q of run.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= drag; q.vy *= drag; q.life -= dt; if (q.life <= 0) q.dead = true; }
  for (const r of run.rings) { r.life -= dt; if (r.life <= 0) r.dead = true; }
  for (const n of run.numbers) n.t += dt;
  run.numbers = run.numbers.filter(n => n.t < 0.75);
  for (const b of run.bolts) b.t -= dt;
  run.bolts = run.bolts.filter(b => b.t > 0);
  run.shake *= Math.exp(-dt * 7);
  run.hurtFlash = Math.max(0, run.hurtFlash - dt * 2.5);
  if (run.banner && (run.banner.t += dt) > 2.8) run.banner = null;
  if (run.toast && (run.toast.t += dt) > 4) run.toast = null;
}

/* ======================= 10. BOSS : OMEGA CORE ====================== */
const BOSS_HP = 160000, BOSS_PHASE2 = 0.6, SHIELD_DIST = 200, SHIELD_HALF = 0.3;

function startBoss() {
  const p = run.p, hp = BOSS_HP * (run.overdrive ? OVERDRIVE : 1);
  for (const e of run.enemies) { e.dead = true; explode(e.x, e.y, ENEMIES[e.type].color, 5, 240); dropGem(e.x, e.y, ENEMIES[e.type].xp); }
  run.boss = { x: p.x, y: p.y - spawnRadius() - 100, vx: 0, vy: 0, r: 118, hp, max: hp, phase: 1, intro: 3, ang: 0, flash: 0,
    drones: [], shields: [], beams: null, pattern: 0, timer: 1, shot: 0, spin: 0, ringCd: 2, summon: 8, dying: 0, dead: false, numCd: 0, numSum: 0 };
  bossGuard();
  banner('ALERTE', "OMEGA CORE EN APPROCHE", C.magenta);
  audio.play('alarm');
  shake(16);
}
function bossGuard() {
  const b = run.boss;
  b.drones = [0, 1].map(i => ({ x: b.x, y: b.y, r: 32, a: i * Math.PI, hp: 5000, max: 5000, flash: 0, dead: false }));
  b.shields = [0, 1, 2, 3].map(i => ({ a: TAU / 8 + i * TAU / 4, hp: 3500, flash: 0, dead: false }));
}
// Teste un impact contre les boucliers, les drones puis le noyau. Renvoie true si le tir est absorbé.
function bossHit(x, y, r, dmg, crit, quiet) {
  const b = run.boss;
  if (b.dying || b.intro > 0) return false;
  for (const d of b.drones) {
    if (d.dead || Math.hypot(d.x - x, d.y - y) > d.r + r) continue;
    d.hp -= dmg; d.flash = 0.08;
    if (!quiet) number(d.x + rand(-35, 35), d.y - rand(10, 60), dmg, crit, '#9adfff');
    if (d.hp <= 0) {
      d.dead = true; run.kills++;
      explode(d.x, d.y, C.violet, 45, 460); ring(d.x, d.y, 130, C.violet, 0.5); shake(10); audio.play('bigKill');
      dropCoin(d.x, d.y, 50); dropGem(d.x, d.y, 40);
    }
    return true;
  }
  const dx = x - b.x, dy = y - b.y, dist = Math.hypot(dx, dy);
  if (!quiet && Math.abs(dist - SHIELD_DIST) < 14 + r) {
    const a = Math.atan2(dy, dx);
    for (const s of b.shields) {
      if (s.dead || Math.abs(angleDiff(a, s.a + b.spin)) > SHIELD_HALF) continue;
      s.hp -= dmg; s.flash = 0.08;
      if (s.hp <= 0) { s.dead = true; explode(x, y, C.orange, 30, 380); shake(6); audio.play('bigKill'); }
      return true;
    }
  }
  if (dist > b.r + r) return false;
  // Les drones vivants alimentent le noyau et réduisent les dégâts reçus.
  const real = dmg * (b.drones.some(d => !d.dead) ? 0.6 : 1);
  b.hp -= real; b.flash = 0.06;
  if (!quiet) { number(x + rand(-45, 45), y + rand(-35, 35), real, crit, '#9adfff'); audio.play('hit', 0.06); }
  if (b.phase === 1 && b.hp <= b.max * BOSS_PHASE2) {
    b.phase = 2; b.beams = null; b.timer = 2.2; b.pattern = 0;
    run.orbs.forEach(o => { o.dead = true; });
    bossGuard();
    banner('PHASE 2', 'NOYAU EN SURCHARGE', C.magenta);
    ring(b.x, b.y, 500, C.magenta, 0.9); explode(b.x, b.y, C.magenta, 80, 700); shake(20); audio.play('alarm');
  }
  if (b.hp <= 0) {
    b.hp = 0; b.dying = 0.001; b.beams = null;
    run.over = 'win'; run.kills++;
    save.stats.wins++;
    if (run.overdrive) save.stats.overdriveWins++;
    run.slow = 0.4;
    run.orbs.forEach(o => { o.dead = true; });
    run.enemies.forEach(e => { e.dead = true; explode(e.x, e.y, ENEMIES[e.type].color, 6, 240); });
    audio.play('bossBoom'); shake(26);
  }
  return true;
}
function updateBoss(dt) {
  const b = run.boss, p = run.p;
  b.flash -= dt;
  b.ang += dt * (b.phase === 2 ? 0.55 : 0.3);
  b.spin += dt * (b.phase === 2 ? 0.65 : 0.4);
  if (b.dying) {
    b.dying += dt;
    if (Math.random() < dt * 16) {
      const x = b.x + rand(-110, 110), y = b.y + rand(-110, 110);
      explode(x, y, pick([C.orange, C.magenta, C.gold]), 14, 360); ring(x, y, rand(40, 110), C.orange); shake(9);
    }
    if (!b.dead && run.overTime > 2.3) {
      b.dead = true;
      explode(b.x, b.y, C.magenta, 160, 900); explode(b.x, b.y, C.gold, 120, 700);
      for (let i = 1; i < 5; i++) ring(b.x, b.y, i * 210, i % 2 ? C.gold : C.magenta, 0.5 + i * 0.2);
      shake(36);
    }
    return;
  }
  const dx = p.x - b.x, dy = p.y - b.y, dist = Math.hypot(dx, dy) || 1;
  if (b.intro > 0) {
    b.intro -= dt;
    const k = 1 - Math.exp(-dt * 1.7);
    b.x += (p.x - b.x) * k; b.y += (p.y - 285 - b.y) * k;
  } else {
    // Poursuite lente, accélérée si le joueur s'enfuit.
    const want = (dist > 700 ? 340 : dist > 330 ? (b.beams ? 25 : 75) : dist < 230 ? -20 : 0) * (run.overdrive ? OVERDRIVE : 1), k = 1 - Math.exp(-dt * 2);
    b.vx += (dx / dist * want - b.vx) * k; b.vy += (dy / dist * want - b.vy) * k;
    b.x += b.vx * dt; b.y += b.vy * dt;
    bossAttack(dt);
    if (dist < b.r + p.r) hurtPlayer(45);
  }
  for (const d of b.drones) {
    d.flash -= dt;
    d.x = b.x + Math.cos(d.a + b.spin * 0.7) * 250; d.y = b.y + Math.sin(d.a + b.spin * 0.7) * 250;
    if (!d.dead && Math.hypot(d.x - p.x, d.y - p.y) < d.r + p.r) hurtPlayer(25);
  }
  for (const s of b.shields) s.flash -= dt;
}
function bossAttack(dt) {
  const b = run.boss, p = run.p, two = b.phase === 2, aim = Math.atan2(p.y - b.y, p.x - b.x);
  const from = (a, speed, dmg) => orb(b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r, a, speed, dmg, C.red, 6.5);
  if (b.beams) {
    const B = b.beams;
    B.t += dt;
    if (B.t > B.warn) {
      if (!B.on) { B.on = true; audio.play('laser'); shake(8); }
      B.a += B.dir * dt * (two ? 0.36 : 0.3);
      for (let i = 0; i < B.n; i++) {
        const a = B.a + i / B.n * TAU, cx = p.x - b.x, cy = p.y - b.y;
        const along = cx * Math.cos(a) + cy * Math.sin(a), off = Math.abs(cy * Math.cos(a) - cx * Math.sin(a));
        if (along > 0 && off < 9 + p.r * 0.7) hurtPlayer(32);
      }
    }
    if (B.t > B.warn + B.dur) { b.beams = null; b.timer = 1; }
    // Anneaux légers pendant les lasers en phase 2.
    if (two && B.on && (b.ringCd -= dt) <= 0) { b.ringCd = 1.9; const o = rand(0, TAU); for (let i = 0; i < 14; i++) from(o + i / 14 * TAU, 150, 20); }
    return;
  }
  if (two && (b.summon -= dt) <= 0) { b.summon = 13; spawnGroup('swarm', 14); }
  b.timer -= dt;
  if (b.timer > 0) return;

  const kind = b.pattern % 4;
  if (kind === 0) {              // anneaux avec brèche d'évasion
    const n = two ? 34 : 26, gap = aim + rand(-0.7, 0.7);
    for (let i = 0; i < n; i++) { const a = i / n * TAU + b.shot * 0.1; if (Math.abs(angleDiff(a, gap)) > 0.26) from(a, two ? 205 : 175, 22); }
    b.timer = two ? 0.85 : 1.1;
    if (++b.shot >= 4) nextPattern(1);
  } else if (kind === 1) {       // spirale à plusieurs bras
    const arms = two ? 5 : 4;
    for (let i = 0; i < arms; i++) from(i / arms * TAU + b.shot * 0.17, two ? 200 : 175, 20);
    b.timer = 0.11;
    if (++b.shot >= (two ? 48 : 36)) nextPattern(0.9);
  } else if (kind === 2) {       // rayons lasers rotatifs, annoncés par un tracé fin
    const n = two ? 4 : 3;
    b.beams = { a: aim + Math.PI / n, n, dir: Math.random() < 0.5 ? -1 : 1, t: 0, warn: 1.3, dur: two ? 5.5 : 4.5, on: false };
    audio.play('charge');
    nextPattern(0);
  } else {                       // éventails visés
    const n = two ? 9 : 7;
    for (let i = 0; i < n; i++) from(aim + (i - (n - 1) / 2) * 0.17, two ? 265 : 235, 22);
    b.timer = two ? 0.5 : 0.65;
    if (++b.shot >= 5) nextPattern(1.1);
  }
  audio.play('enemyShot', 0.1);
}
function nextPattern(delay) { const b = run.boss; b.pattern++; b.shot = 0; b.timer = delay; }

/* ==================== 11. RENDU DU MONDE ET HUD ===================== */
const TILE = 672;
const floorTile = () => sprite('floor', TILE, TILE, g => {
  g.fillStyle = '#0a121d'; g.fillRect(0, 0, TILE, TILE);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? 'rgba(0,243,255,.05)' : 'rgba(0,243,255,.13)';
    g.fillRect(i * 84, 0, 1.4, TILE); g.fillRect(0, i * 84, TILE, 1.4);
  }
  // Circuits imprimés
  const traces = [[40, 130, 200, 130, 236, 166, 330, 166], [420, 60, 420, 130, 470, 180, 470, 260], [60, 420, 150, 420, 190, 460, 300, 460],
    [380, 520, 440, 520, 480, 480, 610, 480], [520, 610, 520, 560, 560, 520], [110, 560, 110, 620, 150, 650, 260, 650], [560, 90, 620, 150, 620, 230]];
  for (const t of traces) {
    poly(g, t, null, 'rgba(90,190,220,.13)', 1.5, false);
    circle(g, t[0], t[1], 4, null, 'rgba(90,190,220,.18)', 1.5); circle(g, t[t.length - 2], t[t.length - 1], 3, 'rgba(90,190,220,.16)');
  }
  circle(g, 336, 336, 46, null, 'rgba(0,243,255,.05)', 2); circle(g, 336, 336, 34, null, 'rgba(0,243,255,.06)', 5);
});
function drawFloor(camX, camY) {
  const t = floorTile(), x0 = -(((camX % TILE) + TILE) % TILE), y0 = -(((camY % TILE) + TILE) % TILE);
  for (let x = x0; x < view.w; x += TILE) for (let y = y0; y < view.h; y += TILE) ctx.drawImage(t.c, x, y, TILE + 0.8, TILE + 0.8);
  // Poussière d'étoiles en parallaxe
  ctx.fillStyle = 'rgba(120,230,255,.35)';
  for (let i = 0; i < 46; i++) {
    const depth = 0.25 + (i % 5) * 0.12;
    const x = (((i * 397.3 - camX * depth) % view.w) + view.w) % view.w, y = (((i * 211.7 - camY * depth) % view.h) + view.h) % view.h;
    ctx.fillRect(x, y, 1 + i % 3 * 0.6, 1 + i % 3 * 0.6);
  }
}
function drawVignette(color = '#02050b', alpha = 0.4) {
  const s = sprite('vig' + color, 320, 180, g => {
    g.translate(160, 90); g.scale(1, 90 / 160);
    const grad = g.createRadialGradient(0, 0, 70, 0, 0, 185);
    grad.addColorStop(0, rgba(color, 0)); grad.addColorStop(1, rgba(color, 1));
    g.fillStyle = grad; g.fillRect(-160, -160, 320, 320);
  });
  ctx.globalAlpha = alpha; ctx.drawImage(s.c, 0, 0, view.w, view.h); ctx.globalAlpha = 1;
}
function lightning(x0, y0, x1, y1, color, width, jitter = 10) {
  const n = Math.max(3, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 24));
  ctx.beginPath(); ctx.moveTo(x0, y0);
  for (let i = 1; i < n; i++) ctx.lineTo(lerp(x0, x1, i / n) + rand(-jitter, jitter), lerp(y0, y1, i / n) + rand(-jitter, jitter));
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = rgba(color, 0.35); ctx.lineWidth = width * 3.5; ctx.stroke();
  ctx.strokeStyle = mix(color, '#ffffff', 0.5); ctx.lineWidth = width; ctx.stroke();
}

function drawWorld() {
  const p = run.p, moving = state === 'play';
  const sx = moving ? rand(-1, 1) * run.shake : 0, sy = moving ? rand(-1, 1) * run.shake : 0;
  const camX = p.x + run.camX - view.w / 2 + sx, camY = p.y + run.camY - view.h / 2 + sy;
  const seen = (o, m) => o.x > camX - m && o.x < camX + view.w + m && o.y > camY - m && o.y < camY + view.h + m;
  drawFloor(camX, camY);
  ctx.save();
  ctx.translate(-camX, -camY);

  if (run.beacon) drawBeacon(run.beacon);
  if (run.levels.aura && run.over !== 'lose') {
    const r = p.auraR * (1 + Math.sin(run.t * 6) * 0.015);
    glow(p.x, p.y, r * 1.25, C.violet, 0.2);
    ctx.strokeStyle = rgba(C.violet, 0.5); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
    const a = run.t * 2; lightning(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, p.x + Math.cos(a + 0.9) * r, p.y + Math.sin(a + 0.9) * r, C.violet, 1.4, 7);
  }
  for (const g of run.gems) if (seen(g, 20)) {
    if (g.pull) streak(g, g.value >= 10 ? C.violet : g.value >= 2 ? C.emerald : C.blue);
    blit(gemSprite(g.value >= 10 ? 2 : g.value >= 2 ? 1 : 0), g.x, g.y);
  }
  for (const c of run.coins) if (seen(c, 20)) {
    if (c.pull) streak(c, C.gold);
    ctx.save(); ctx.translate(c.x, c.y); ctx.scale(0.35 + 0.65 * Math.abs(Math.cos(clock * 3 + c.x)), 1); icon('coin', 0, 0, 19, C.gold); ctx.restore();
  }
  for (const c of run.chests) if (seen(c, 60)) {
    glow(c.x, c.y, 95 + Math.sin(clock * 5) * 10, C.gold, 0.5);
    icon('chest', c.x, c.y + Math.sin(clock * 3) * 4, 62, C.gold, 9);
  }
  for (const e of run.enemies) if (seen(e, 60)) {
    if (e.type === 'hunter') { // sillage
      ctx.strokeStyle = rgba(C.red, e.charge > 0 ? 0.6 : 0.22); ctx.lineWidth = e.charge > 0 ? 7 : 4;
      ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x - e.vx * 0.2, e.y - e.vy * 0.2); ctx.stroke();
    }
    if (e.elite) glow(e.x, e.y, e.r * 2.3, C.gold, 0.4 + Math.sin(clock * 6) * 0.1);
    blit(e.elite ? enemySprite(e.type, e.r, e.flash > 0, C.amber) : enemySprite(e.type, e.r, e.flash > 0), e.x, e.y, e.ang);
    if (e.stun > 0) lightning(e.x - e.r, e.y, e.x + e.r, e.y, C.violet, 1.2, 8);
    if (e.type === 'tank' && !e.elite && e.hp < e.max) {
      ctx.fillStyle = '#1a1030'; ctx.fillRect(e.x - 26, e.y - 50, 52, 5);
      ctx.fillStyle = C.violet; ctx.fillRect(e.x - 26, e.y - 50, 52 * e.hp / e.max, 5);
    }
  }
  if (run.boss) drawBoss();
  for (const s of run.shots) if (seen(s, 40)) blit(shotSprite(run.ship), s.x, s.y, s.ang);
  if (run.over !== 'lose') { if (p.beamOn > 0) drawPlasma(); drawPlayer(); }
  for (const o of run.orbs) if (seen(o, 30)) blit(orbSprite(o.color), o.x, o.y);

  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const q of run.parts) if (seen(q, 30)) {
    ctx.globalAlpha = clamp(q.life / q.max, 0, 1);
    ctx.strokeStyle = q.color; ctx.lineWidth = q.size;
    ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 0.05, q.y - q.vy * 0.05); ctx.stroke();
  }
  for (const r of run.rings) {
    const k = 1 - r.life / r.max;
    ctx.globalAlpha = 1 - k; ctx.strokeStyle = r.color; ctx.lineWidth = 1 + 5 * (1 - k);
    ctx.beginPath(); ctx.arc(r.x, r.y, r.radius * (1 - Math.pow(1 - k, 3)), 0, TAU); ctx.stroke();
    if (k < 0.5) glow(r.x, r.y, r.radius * 0.8, r.color, 0.5 - k);
  }
  ctx.globalAlpha = 1;
  for (const b of run.bolts) lightning(b.x0, b.y0, b.x1, b.y1, C.violet, 1.6);
  ctx.globalCompositeOperation = 'source-over';

  for (const n of run.numbers) {
    ctx.globalAlpha = clamp((0.75 - n.t) * 3, 0, 1);
    const pop = 1 + Math.max(0, 0.12 - n.t) * 4;
    text(ctx, n.str, n.x, n.y - n.t * 46, (n.crit ? 24 : 18) * pop, n.crit ? C.gold : n.color, { align: 'center', weight: 700 });
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  drawVignette();
  const low = p.hp / p.max < 0.25 && !run.over ? 0.25 + Math.sin(clock * 6) * 0.12 : 0;
  if (run.hurtFlash > 0 || low) drawVignette('#ff0033', Math.max(run.hurtFlash * 0.5, low));
}
function streak(o, color) {
  ctx.strokeStyle = rgba(color, 0.35); ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x - o.vx * 0.07, o.y - o.vy * 0.07); ctx.stroke();
}
function drawPlasma() {
  const p = run.p, a = p.ang - Math.PI / 2, nx = Math.cos(a), ny = Math.sin(a), w = p.beamOn * (1 + Math.sin(clock * 60) * 0.12);
  const x0 = p.x + nx * 34, y0 = p.y + ny * 34, x1 = p.x + nx * p.beamLen, y1 = p.y + ny * p.beamLen;
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const [size, color] of [[38, rgba(C.pink, 0.14)], [22, rgba(run.ship.glow, 0.45)], [9, '#ffffff']]) {
    ctx.strokeStyle = color; ctx.lineWidth = size * w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  lightning(x0, y0, x1, y1, C.pink, 1.3, 11);
  glow(x0, y0, 42, '#ffffff', 0.7 * p.beamOn); glow(x1, y1, 60, C.pink, 0.6 * p.beamOn);
}
function drawTeslaRing() {
  const p = run.p;
  ctx.strokeStyle = 'rgba(95,232,255,.22)'; ctx.lineWidth = 26; ctx.beginPath(); ctx.arc(p.x, p.y, p.orbit, 0, TAU); ctx.stroke();
  for (let i = 0; i < p.drones; i++) {
    // Arc électrique entre deux drones voisins, découpé pour suivre le cercle.
    const a0 = dronePos(i).a, step = TAU / p.drones / 2;
    for (let k = 0; k < 2; k++) {
      const a = a0 + k * step, b = a + step;
      lightning(p.x + Math.cos(a) * p.orbit, p.y + Math.sin(a) * p.orbit, p.x + Math.cos(b) * p.orbit, p.y + Math.sin(b) * p.orbit, '#5fe8ff', 1.8, 8);
    }
  }
}
function drawBeacon(b) {
  const k = clamp(b.progress / HACK_TIME, 0, 1), c = C.emerald;
  glow(b.x, b.y, HACK_RADIUS * 1.2, c, b.inside ? 0.35 : 0.18);
  ctx.fillStyle = rgba(c, 0.06); ctx.beginPath(); ctx.arc(b.x, b.y, HACK_RADIUS, 0, TAU); ctx.fill();
  ctx.strokeStyle = rgba(c, 0.55); ctx.lineWidth = 3; ctx.setLineDash([22, 14]); ctx.lineDashOffset = -clock * 30;
  ctx.beginPath(); ctx.arc(b.x, b.y, HACK_RADIUS, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  // Jauge de piratage au sol
  ctx.lineCap = 'butt'; ctx.lineWidth = 13;
  ctx.strokeStyle = rgba(c, 0.14); ctx.beginPath(); ctx.arc(b.x, b.y, HACK_RADIUS - 16, 0, TAU); ctx.stroke();
  if (k > 0) {
    ctx.fillStyle = rgba(c, 0.13); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.arc(b.x, b.y, HACK_RADIUS - 22, -TAU / 4, -TAU / 4 + TAU * k); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(b.x, b.y, HACK_RADIUS - 16, -TAU / 4, -TAU / 4 + TAU * k); ctx.stroke();
  }
  icon('beacon', b.x, b.y, 66, c, 9);
  text(ctx, k > 0 ? `PIRATAGE ${Math.floor(k * 100)}%` : 'BALISE DE DONNÉES', b.x, b.y - HACK_RADIUS - 20, 21, '#b8ffdc', { align: 'center', weight: 700 });
}
function drawPlayer() {
  const p = run.p;
  glow(p.x, p.y, 95, run.ship.glow, 0.28);
  if (p.dash > 0) for (let i = 1; i < 5; i++) {
    ctx.globalAlpha = 0.35 - i * 0.07; blit(shipSprite(run.ship, 92), p.x - p.vx * i * 0.018, p.y - p.vy * i * 0.018, p.ang);
  }
  ctx.globalAlpha = p.inv > 0 && p.dash <= 0 && Math.sin(clock * 45) > 0.2 ? 0.45 : 1;
  drawShip(run.ship, p.x, p.y, 92, p.ang, p.thrust, clock);
  ctx.globalAlpha = 1;
  if (p.shield) {
    ctx.strokeStyle = rgba(C.gold, 0.7 + Math.sin(clock * 4) * 0.2); ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 58, 0, TAU); ctx.stroke(); glow(p.x, p.y, 78, C.gold, 0.22);
  }
  if (p.drones) {
    ctx.strokeStyle = 'rgba(0,243,255,.12)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, p.orbit, 0, TAU); ctx.stroke();
    if (run.evo.drones) drawTeslaRing();
    for (let i = 0; i < p.drones; i++) { const d = dronePos(i); blit(droneSprite(), d.x, d.y, clock * 3); }
  }
}

const bossSprite = layer => centered('boss' + layer, 440, g => {
  const c = '#ff2f55', dark = '#2a1826';
  g.shadowColor = c; g.shadowBlur = 16 * view.scale;
  if (layer === 'outer') {
    circle(g, 0, 0, 118, '#1d0f1c', c, 4);
    for (let i = 0; i < 8; i++) {
      g.save(); g.rotate(i * TAU / 8);
      poly(g, [-34, -92, -26, -140, 26, -140, 34, -92, 18, -70, -18, -70], dark, '#6d4256', 4);
      poly(g, [-15, -100, -20, -150, 0, -174, 20, -150, 15, -100], mix(dark, c, 0.65), '#ff8a94', 3);
      poly(g, [-6, -112, -8, -146, 8, -146, 6, -112], '#ff5f70');
      g.rotate(TAU / 16); poly(g, [-11, -110, -13, -142, 13, -142, 11, -110], '#3a2a3a', '#7d5468', 3);
      g.restore();
    }
    for (const r of [104, 90]) circle(g, 0, 0, r, null, mix(c, '#ff9d3c', 0.4), 5);
  } else {
    circle(g, 0, 0, 78, '#2a0f1e', '#7d3a50', 5);
    for (let i = 0; i < 8; i++) {
      g.save(); g.rotate(i * TAU / 8);
      poly(g, [-8, -34, -11, -72, 11, -72, 8, -34], mix(dark, c, 0.7), '#ff9aa0', 2.5); g.restore();
    }
    circle(g, 0, 0, 58, null, c, 4);
    poly(g, regular(8, 36, TAU / 16), '#5a1226', '#ff8a70', 5);
    circle(g, 0, 0, 20, '#ff6a50', '#ffd0a0', 4); circle(g, 0, 0, 10, '#fff4d8');
  }
});
const bossDroneSprite = () => centered('bossDrone', 110, g => {
  g.shadowColor = C.red; g.shadowBlur = 10 * view.scale;
  for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * TAU / 4 + TAU / 8); poly(g, [-14, -26, 14, -26, 18, -40, -18, -40], '#3a2a3a', C.red, 2.5); g.restore(); }
  circle(g, 0, 0, 28, '#3d3444', '#8c7f96', 3); circle(g, 0, 0, 17, '#3a0a18', C.red, 4); circle(g, 0, 0, 7, '#ffd9d0');
});
function drawBoss() {
  const b = run.boss;
  if (b.dead) return;
  const wob = b.dying ? rand(-5, 5) : 0, x = b.x + wob, y = b.y + wob, live = b.drones.filter(d => !d.dead);
  glow(x, y, 330, C.magenta, 0.4 + Math.sin(clock * 4) * 0.08);
  if (b.beams) drawBeams(b);
  if (!b.dying) {
    for (const d of live) {
      lightning(d.x, d.y, x + (d.x - x) * 0.55, y + (d.y - y) * 0.55, C.violet, 2.2, 9);
      blit(bossDroneSprite(), d.x, d.y, clock);
      if (d.flash > 0) glow(d.x, d.y, 50, '#ffffff', 0.6);
      ctx.fillStyle = '#200810'; ctx.fillRect(d.x - 28, d.y + 48, 56, 5); ctx.fillStyle = C.red; ctx.fillRect(d.x - 28, d.y + 48, 56 * d.hp / d.max, 5);
    }
    for (const s of b.shields) if (!s.dead) {
      const a = s.a + b.spin;
      for (const [r, w, col] of [[SHIELD_DIST, 20, rgba(C.orange, 0.22)], [SHIELD_DIST + 9, 3, C.orange], [SHIELD_DIST - 9, 2, '#ff7a50']]) {
        ctx.strokeStyle = s.flash > 0 ? '#ffffff' : col; ctx.lineWidth = w; ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.arc(x, y, r, a - SHIELD_HALF, a + SHIELD_HALF); ctx.stroke();
      }
    }
  }
  blit(bossSprite('outer'), x, y, b.ang);
  blit(bossSprite('inner'), x, y, -b.ang * 1.7);
  glow(x, y, 60 + Math.sin(clock * 8) * 8, b.phase === 2 ? C.gold : C.orange, 0.7);
  if (b.flash > 0) glow(x, y, 150, '#ffffff', 0.18);
}
function drawBeams(b) {
  const B = b.beams, len = 1600;
  ctx.lineCap = 'butt';
  for (let i = 0; i < B.n; i++) {
    const a = B.a + i / B.n * TAU, x0 = b.x + Math.cos(a) * 60, y0 = b.y + Math.sin(a) * 60, x1 = b.x + Math.cos(a) * len, y1 = b.y + Math.sin(a) * len;
    const layers = B.on ? [[34, rgba(C.magenta, 0.16)], [18, rgba('#ff2fa0', 0.5)], [6 + Math.sin(clock * 50) * 2, '#ffd8f4']]
      : [[2, rgba(C.magenta, 0.35 + 0.35 * Math.sin(clock * 24))], [18, rgba(C.magenta, 0.1)]];
    for (const [w, col] of layers) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  }
}

/* --- HUD --- */
// Partie fixe du HUD (cadres et équerres), rendue une seule fois.
const hudDrop = () => view.portrait ? 170 : 0;
function hudFrame(boss) {
  const drop = hudDrop();
  return sprite('hud' + boss, view.w, view.h, g => {
    const W = view.w, H = view.h, mid = W / 2, edge = 'rgba(70,190,215,.6)', soft = 'rgba(70,190,215,.3)';
    g.shadowColor = C.cyan; g.shadowBlur = 6 * view.scale;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      g.save(); g.translate(sx > 0 ? 0 : W, sy > 0 ? 0 : H); g.scale(sx, sy);
      poly(g, [16, 158, 16, 34, 32, 18, 74, 18], null, edge, 4, false); poly(g, [74, 20, 330, 20], null, soft, 1.5, false); poly(g, [17, 158, 17, 175], null, soft, 1.5, false);
      g.restore();
    }
    // Panneau de coque
    paintPanel(g, 110, 34, 218, boss ? 84 : 74, C.cyan, { cut: 10, line: 0.4 });
    paintPanel(g, 32, 36, 76, 78, C.cyan, { cut: 10, line: 0.9 });
    if (boss) {
      const x = mid - 310;
      g.save(); g.translate(0, drop);
      g.shadowColor = C.red;
      poly(g, [x, 58, x + 22, 40, x + 598, 40, x + 620, 58, x + 598, 94, x + 22, 94].map((v, i) => i % 2 && v === 94 ? 88 : v), 'rgba(40,8,16,.85)', '#ff5a5a', 4);
      hatch(g, mid - 246, 28, 9, rgba('#ff5a5a', 0.7), -1, 14); hatch(g, mid + 162, 28, 9, rgba('#ff5a5a', 0.7), 1, 14);
      g.restore();
      paintPanel(g, W - 232, 32, 200, 96, C.cyan, { cut: 10, line: 0.35 });
    } else {
      g.save(); g.translate(0, drop);
      poly(g, [mid - 284, 0, mid - 238, 62, mid - 76, 62, mid - 54, 95, mid + 54, 95, mid + 76, 62, mid + 238, 62, mid + 284, 0], 'rgba(9,26,40,.9)', edge, 2.5, false);
      poly(g, [mid - 270, 20, mid - 238, 62, mid - 170, 62], null, C.cyan, 4, false); poly(g, [mid + 270, 20, mid + 238, 62, mid + 170, 62], null, C.cyan, 4, false);
      hatch(g, mid - 332, 20, 6, rgba(C.cyan, 0.4), -1); hatch(g, mid + 278, 20, 6, rgba(C.cyan, 0.4), 1);
      g.restore();
      paintPanel(g, W - 272, 34, 242, 56, C.cyan, { cut: 10, line: 0.6 });
      g.fillStyle = soft; g.fillRect(W - 115, 44, 1.5, 36);
    }
    // Arme principale, en bas à gauche
    paintPanel(g, 32, H - 88, 60, 58, C.cyan, { cut: 8, line: 0.7 });
    paintPanel(g, 96, H - 88, 153, 58, C.cyan, { cut: 8, line: 0.4 });
    paintPanel(g, 260, H - 88, 56, 58, C.cyan, { cut: 8, line: 0.6 });
    hatch(g, 98, H - 100, 6, rgba(C.cyan, 0.35));
    // Armes actives, en bas à droite
    poly(g, [W - 230, H - 20, W - 230, H - 82, W - 212, H - 98, W - 24, H - 98, W - 24, H - 20], 'rgba(9,26,40,.85)', edge, 2);
    hatch(g, W - 122, H - 112, 10, rgba(C.cyan, 0.55), 1, 9);
  });
}
function specialInfo() {
  const p = run.p, id = run.ship.id;
  if (id === 'viper') return { icon: 'dash', ratio: 1 - Math.max(0, p.dashCd) / 3 };
  if (id === 'titan') return { icon: 'shield', ratio: p.shield ? 1 : 1 - p.shieldCd / 15 };
  return { icon: 'fan', ratio: (p.volley % 4 + 1) / 4 };
}
function iconButton(name, x, y, size, action, color = C.ice) {
  const b = button(x, y, size, size, action);
  panel(x, y, size, size, b.hot ? C.white : C.cyan, { cut: 7, line: 0.6, glow: b.hot ? 14 : 5 });
  icon(name, x + size / 2, y + size / 2, size * 0.5, color, 2);
}
// Élite, bonus actifs, notification de défi et flèches vers les objectifs hors écran.
function drawEventHUD(mid, drop) {
  const elite = run.enemies.find(e => e.elite && !e.dead);
  if (elite) {
    text(ctx, elite.elite, mid, 114 + drop, 19, C.gold, { align: 'center', weight: 700 });
    bar(mid - 200, 127 + drop, 400, 16, elite.hp / elite.max, '#c97a00', '#ffe066');
    objectiveArrow(elite, 'skull', C.gold);
  }
  for (const c of run.chests) objectiveArrow(c, 'chest', C.gold);
  if (run.beacon) objectiveArrow(run.beacon, 'beacon', C.emerald);
  Object.keys(run.buffs).forEach((id, i) => {
    const b = BUFFS[id], x = 32 + i * 212, y = 130;
    panel(x, y, 202, 42, b.color, { cut: 7, tint: 0.25, line: 0.8 });
    icon(b.icon, x + 24, y + 20, 26, b.color, 3);
    text(ctx, b.name, x + 46, y + 16, 17, C.white, { weight: 700, max: 146 });
    ctx.fillStyle = 'rgba(4,10,18,.8)'; ctx.fillRect(x + 46, y + 28, 144, 6);
    ctx.fillStyle = b.color; ctx.fillRect(x + 46, y + 28, 144 * clamp(run.buffs[id] / BUFF_TIME, 0, 1), 6);
  });
  if (run.toast) {
    const t = run.toast, y = view.h - 160;
    ctx.globalAlpha = clamp(Math.min(t.t * 5, (4 - t.t) * 2), 0, 1);
    panel(mid - 220, y, 440, 46, C.gold, { cut: 9, tint: 0.3 });
    icon('trophy', mid - 192, y + 23, 30, C.gold, 3);
    text(ctx, t.text, mid + 18, y + 24, 19, C.white, { align: 'center', weight: 700, max: 370 });
    ctx.globalAlpha = 1;
  }
}
function objectiveArrow(target, name, color) {
  const W = view.w, H = view.h, px = W / 2 - run.camX, py = H / 2 - run.camY;
  const dx = target.x - run.p.x, dy = target.y - run.p.y, sx = px + dx, sy = py + dy;
  if (sx > 20 && sx < W - 20 && sy > 20 && sy < H - 20) return;
  // Marges : la flèche reste hors des panneaux du HUD.
  const x0 = 62, x1 = W - 62, y0 = view.portrait ? 340 : 215, y1 = H - 175;
  const k = Math.min(dx > 0 ? (x1 - px) / dx : dx < 0 ? (x0 - px) / dx : Infinity, dy > 0 ? (y1 - py) / dy : dy < 0 ? (y0 - py) / dy : Infinity);
  const x = px + dx * k, y = py + dy * k, a = Math.atan2(dy, dx), pulse = 1 + Math.sin(clock * 6) * 0.06;
  glow(x, y, 58, color, 0.45);
  circle(ctx, x, y, 27 * pulse, 'rgba(6,16,28,.92)', color, 3);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); poly(ctx, [34, -11, 52, 0, 34, 11], color); ctx.restore();
  icon(name, x, y, 32, color, 2);
  text(ctx, `${Math.round(Math.hypot(dx, dy) / 10)} m`, x, y + 43, 18, C.white, { align: 'center', weight: 700 });
}
function drawHUD() {
  const p = run.p, W = view.w, H = view.h, mid = W / 2, boss = run.boss, special = specialInfo();
  const f = hudFrame(boss ? 1 : 0);
  ctx.drawImage(f.c, 0, 0, f.w, f.h);
  const drop = hudDrop();

  blit(shipSprite(run.ship, 58), 70, 75);
  text(ctx, 'PV', 119, 48, 17, C.emerald, { weight: 700 });
  text(ctx, `${fmt(Math.max(0, Math.ceil(p.hp)))}/${fmt(p.max)}`, 144, 48, 17, C.white, { weight: 700 });
  const low = p.hp / p.max < 0.3;
  bar(118, 60, 196, 18, p.hp / p.max, low ? '#c01838' : '#21b86c', low ? '#ff5470' : '#6ff0a0');
  icon(special.icon, 126, 93, 15, special.ratio >= 1 ? C.ice : C.dim, 2);
  bar(140, 87, 150, 11, special.ratio, '#2a78d8', '#7fd0ff');
  if (boss) text(ctx, `NIVEAU ${run.level}`, 119, 109, 13, C.ice);

  if (boss) {
    text(ctx, 'BOSS: OMEGA CORE', mid, 24 + drop, 26, '#ff6a62', { align: 'center', weight: 700 });
    bar(mid - 286, 50 + drop, 572, 26, boss.hp / boss.max, '#d8102e', '#ff8a5a');
    text(ctx, `[PV ${fmt(boss.hp)} / ${fmt(boss.max)} | PHASE ${boss.phase}/2]`, mid, 104 + drop, 15, '#ffb4ae', { align: 'center' });
    text(ctx, fmtTime(run.t), W - 46, 54, 27, C.white, { align: 'right', weight: 700 });
    text(ctx, fmt(run.credits), W - 70, 86, 17, C.gold, { align: 'right' }); icon('coin', W - 54, 85, 15, C.gold, 2);
    text(ctx, fmt(run.kills), W - 70, 110, 17, C.white, { align: 'right' }); icon('skull', W - 54, 110, 18, C.dim, 1);
  } else {
    text(ctx, `NIVEAU ${run.level}`, mid, 18 + drop, 18, C.white, { align: 'center', weight: 700 });
    bar(mid - 236, 33 + drop, 472, 21, run.xp / run.xpNeed, '#3a55d8', '#5ce4f4');
    const overlay = state === 'levelup' || state === 'reward';
    if (!overlay) text(ctx, fmtTime(run.t), mid, 77 + drop, 30, C.white, { align: 'center', weight: 700 });
    if (!overlay) text(ctx, `VAGUE ${run.wave} / ${WAVES}`, mid + 84, 78 + drop, 15, C.dim);
    if (!overlay && run.overdrive) text(ctx, 'OVERDRIVE', mid - 84, 78 + drop, 15, C.magenta, { align: 'right', weight: 700 });
    icon('coin', W - 244, 62, 30, C.gold);
    text(ctx, 'CRÉDITS', W - 220, 49, 13, C.gold); text(ctx, fmt(run.credits), W - 220, 70, 22, C.gold, { weight: 700, max: 100 });
    text(ctx, 'KILLS', W - 101, 49, 13, C.dim); text(ctx, fmt(run.kills), W - 101, 70, 22, C.white, { weight: 700, max: 66 });
  }

  // Améliorations acquises
  const owned = CARDS.filter(c => c.id !== 'repair' && run.levels[c.id]);
  owned.forEach((c, i) => {
    const evo = run.evo[c.id] && EVOLUTIONS.find(v => v.weapon === c.id);
    const x = W - 66 - i * 42, y = boss ? 140 : 101, col = evo ? evo.color : RARITY[c.rarity].color;
    panel(x, y, 35, 35, col, { cut: 5, line: 0.6, glow: 4 });
    icon(evo ? evo.icon : c.icon, x + 17.5, y + 16, 20, col, 1);
    text(ctx, evo ? 'U' : run.levels[c.id] >= c.max ? 'M' : String(run.levels[c.id]), x + 33, y + 31, 12, C.white, { align: 'right', weight: 700 });
  });

  icon(run.evo.double ? 'plasma' : 'laser', 62, H - 59, 34, run.evo.double ? C.pink : run.ship.glow);
  text(ctx, run.evo.double ? EVOLUTIONS[0].short : run.ship.weapon, 104, H - 71, 14, C.white, { max: 138 });
  bar(104, H - 57, 136, 15, 1 - p.fireCd / p.fireMax, '#2f7fe0', '#8fd8ff');
  icon(special.icon, 288, H - 59, 32, special.ratio >= 1 ? run.ship.glow : C.dim);

  const weapons = [[run.evo.double ? 'plasma' : 'laser', run.evo.double ? C.pink : C.red, 1 - p.fireCd / p.fireMax, true], [run.evo.drones ? 'tesla' : 'orbit', C.blue, p.droneAng / TAU, p.drones > 0], [run.evo.aura ? 'storm' : 'aura', C.violet, 1 - p.auraCd / 0.5, run.levels.aura > 0]];
  weapons.forEach(([name, col, ratio, on], i) => {
    const x = W - 190 + i * 64, y = H - 57;
    circle(ctx, x, y, 26, 'rgba(6,16,28,.9)', 'rgba(70,190,215,.3)', 3);
    if (on) { ctx.strokeStyle = C.ice; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, 26, -TAU / 4, -TAU / 4 + TAU * clamp(ratio, 0, 1)); ctx.stroke(); }
    ctx.globalAlpha = on ? 1 : 0.2; icon(name, x, y, 28, col); ctx.globalAlpha = 1;
  });

  if (state !== 'play') return;
  drawEventHUD(mid, drop);
  const bx = boss ? W - 330 : W - 366;
  iconButton('pause', bx, 38, 38, pauseGame);
  iconButton(save.muted ? 'mute' : 'sound', bx + 46, 38, 38, toggleMute);
  if (run.ship.id === 'viper' && pointer.touch) iconButton('dash', W - 130, H - 230, 92, dash, special.ratio >= 1 ? C.cyan : C.dim);
  if (run.banner) {
    const b = run.banner, a = Math.min(1, b.t * 4, (2.8 - b.t) * 2);
    ctx.globalAlpha = clamp(a, 0, 1);
    neonText(b.title, mid, 200 + drop, 50, b.color); text(ctx, b.sub, mid, 240 + drop, 19, C.white, { align: 'center' });
    ctx.globalAlpha = 1;
  }
}

/* ============================ 12. ÉCRANS ============================ */
// Exécute fn dans le repère des maquettes (1344 x 756, centré).
function layout(fn) {
  ctx.save(); ctx.translate(view.ox, view.oy); ui.tx = view.ox; ui.ty = view.oy;
  fn();
  ctx.restore(); ui.tx = ui.ty = 0;
}
// Portrait : les zones de la maquette (rect = [x, y, l, h]) sont empilées en rangées centrées.
function flow(rows) {
  const heights = rows.map(row => Math.max(...row.map(([rect]) => rect[3])));
  const widths = rows.map(row => row.reduce((sum, [rect]) => sum + rect[2], 0));
  const total = heights.reduce((a, b) => a + b, 0);
  const k = Math.min(view.w / Math.max(...widths), view.h / total);
  let y = (view.h - total * k) / 2;
  rows.forEach((row, i) => {
    let x = (view.w - widths[i] * k) / 2;
    for (const [rect, draw] of row) {
      ui.tx = x - rect[0] * k; ui.ty = y - rect[1] * k; ui.k = k;
      ctx.save(); ctx.translate(ui.tx, ui.ty); ctx.scale(k, k);
      draw();
      ctx.restore();
      x += rect[2] * k;
    }
    y += heights[i] * k;
  });
  ui.tx = ui.ty = 0; ui.k = 1;
}
// Paysage : la maquette d'un bloc ; portrait : ses zones réagencées.
function compose(blocks, rows) {
  if (view.portrait) flow(rows);
  else layout(() => blocks.forEach(draw => draw()));
}
function dim(alpha) { ctx.fillStyle = `rgba(5,9,18,${alpha})`; ctx.fillRect(0, 0, view.w, view.h); }
function menuBackground() { drawFloor(clock * 9, clock * 5); drawVignette('#02050b', 0.55); }
function neonButton(label, x, y, w, h, color, action, o = {}) {
  const enabled = o.enabled !== false, b = button(x, y, w, h, action, enabled), col = enabled ? color : '#587080';
  panel(x, y, w, h, col, { cut: o.cut || 8, tint: b.hot ? 0.55 : 0.3, glow: b.hot ? 18 : 8, frame: o.frame || false, line: 0.9 });
  if (b.focus) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x - 5, y - 5, w + 10, h + 10); }
  const size = o.size || 17, tw = o.icon ? size * 1.5 : 0;
  text(ctx, label, x + w / 2 + (o.iconRight ? -tw / 2 : tw / 2), y + h / 2 + 1, size, enabled ? '#fff' : '#8ea5b2', { align: 'center', weight: 700, max: w - 24 - tw });
  if (o.icon) {
    const half = Math.min(ctx.measureText(label).width, w - 24 - tw) / 2 + size * 0.75;
    icon(o.icon, x + w / 2 + (o.iconRight ? half : -half), y + h / 2, size * 1.05, enabled ? mix(color, '#ffffff', 0.5) : '#8ea5b2', 3);
  }
}
function titleBracket(x0, x1, y, h, color) {
  const s = sprite(`br${x0}|${x1}|${h}`, x1 - x0 + 60, h + 40, g => {
    const w = x1 - x0; g.translate(30, 20); g.shadowColor = color; g.shadowBlur = 10 * view.scale;
    poly(g, [16, 0, 0, 16, 0, h - 16, 16, h], null, color, 4, false); poly(g, [w - 16, 0, w, 16, w, h - 16, w - 16, h], null, color, 4, false);
  });
  ctx.drawImage(s.c, x0 - 30, y - 20, s.w, s.h);
  for (const d of [-1, 1]) {
    const x = d < 0 ? x0 : x1;
    poly(ctx, [x + d * 12, y + h / 2, x + d * 60, y + h / 2, x + d * 76, y + h / 2 - 12, x + d * 150, y + h / 2 - 12], null, rgba(color, 0.45), 2, false);
  }
}

/* --- Hangar (maquette 3) --- */
function drawHangar() {
  menuBackground();
  const title = () => {
    const frame = sprite('title', 700, 120, g => {
      g.translate(20, 14); g.shadowColor = C.cyan; g.shadowBlur = 8 * view.scale;
      poly(g, [4, 78, 4, 18, 18, 4, 168, 4, 178, 0], null, C.cyan, 3, false);
      poly(g, [418, 88, 436, 74, 610, 74, 628, 56, 628, 22, 614, 8, 580, 8], null, C.cyan, 3, false);
      hatch(g, 68, -4, 5, rgba(C.cyan, 0.5)); hatch(g, 526, 78, 6, rgba(C.cyan, 0.5)); circle(g, 576, 8, 3.5, null, C.cyan, 2);
    });
    ctx.drawImage(frame.c, 20, 20, frame.w, frame.h);
    const w = displayText('NEON SWARM:', 70, 75, 27, C.ice, { glow: C.cyan });
    displayText('OUTPOST', 70 + w + 24, 75, 27, '#d08bff', { glow: '#a030ff' });
    text(ctx, 'v2.0', 676, 84, 18, '#8fa9b8');
    text(ctx, 'HANGAR & AMÉLIORATIONS PERMANENTES', 69, 113, 19, '#74c7dc', { max: 372 });

  };
  const credits = () => {
    const grad = ctx.createLinearGradient(980, 0, 1310, 0);
    grad.addColorStop(0, 'rgba(255,190,40,0)'); grad.addColorStop(0.6, 'rgba(255,190,40,.22)'); grad.addColorStop(1, 'rgba(255,190,40,0)');
    ctx.fillStyle = grad; ctx.fillRect(980, 55, 330, 48);
    text(ctx, `CRÉDITS: ${fmt(save.credits)}`, 1246, 80, 31, '#ffd257', { align: 'right', weight: 700 });
    icon('coin', 1273, 79, 34, C.gold, 9);
    iconButton(save.muted ? 'mute' : 'sound', 900, 56, 46, toggleMute);

  };
  const actions = () => {
    const owned = save.owned[save.ship];
    const go = next => () => { audio.play('click'); setState(next); }, ready = claimable();
    neonButton('VAISSEAUX', 584, 648, 118, 36, C.cyan, go('ships'), { size: 16 });
    neonButton('BESTIAIRE', 584, 690, 118, 36, C.red, go('bestiary'), { size: 16 });
    neonButton('DÉFIS', 712, 648, 108, 78, C.gold, go('challenges'), { size: 21 });
    icon('trophy', 766, 666, 22, C.gold, 2);
    if (ready) {
      circle(ctx, 818, 650, 13 + Math.sin(clock * 6), C.magenta, '#ffffff', 2);
      text(ctx, String(ready), 818, 651, 17, '#ffffff', { align: 'center', weight: 700 });
    }
    // Le mode Overdrive apparaît après la première victoire.
    const unlocked = save.stats.wins > 0, width = unlocked ? 262 : 386;
    neonButton(owned ? 'LANCER LA MISSION' : 'VAISSEAU VERROUILLÉ', 840, 654, width, 64, C.cyan, () => launch(), { frame: true, size: unlocked ? 23 : 29, cut: 12, icon: owned ? 'play' : null, iconRight: true, enabled: owned });
    if (unlocked) {
      neonButton('MODE OVERDRIVE', 1118, 654, 170, 64, C.magenta, () => launch(true), { frame: true, size: 19, cut: 12, enabled: owned });
      text(ctx, 'CRÉDITS x2', 1203, 706, 14, owned ? '#ffb3c8' : '#8ea5b2', { align: 'center' });
    }
  };
  compose([title, credits, drawShipPanel, drawMetaPanel, actions], [
    [[[20, 20, 680, 120], title]], [[[890, 45, 420, 70], credits]], [[[50, 160, 498, 564], drawShipPanel]],
    [[[575, 162, 725, 474], drawMetaPanel]], [[[575, 638, 725, 92], actions]]
  ]);
}
function changeShip(step) { save.ship = (save.ship + step + SHIPS.length) % SHIPS.length; audio.play('click'); if (save.owned[save.ship]) persist(); }
function buyShip(i) {
  if (save.credits < SHIPS[i].cost) { audio.play('deny'); return; }
  save.credits -= SHIPS[i].cost; save.owned[i] = true; save.ship = i;
  audio.play('buy'); persist();
}
function drawShipPanel() {
  const ship = SHIPS[save.ship], owned = save.owned[save.ship], m = save.meta;
  panel(60, 170, 478, 542, C.cyan, { cut: 18, frame: true, tint: 0.1 });
  iconButton('prev', 92, 200, 48, () => changeShip(-1), C.white);
  iconButton('next', 458, 200, 48, () => changeShip(1), C.white);
  text(ctx, owned ? 'VAISSEAU ACTIF :' : 'VAISSEAU VERROUILLÉ :', 299, 205, 20, owned ? '#58d3e6' : '#ff8a80', { align: 'center' });
  text(ctx, ship.model, 299, 236, 34, C.white, { align: 'center', weight: 700 });

  // Plateforme circulaire en perspective
  const pad = sprite('pad' + ship.id, 430, 220, g => {
    g.translate(215, 100);
    const ell = (y, rx, ry, fill, stroke, lw) => { g.beginPath(); g.ellipse(0, y, rx, ry, 0, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
    ell(20, 186, 84, '#0a121c', '#2c4658', 2); ell(0, 186, 84, '#14222f', '#4a6c80', 2);
    g.shadowColor = ship.glow; g.shadowBlur = 16 * view.scale;
    g.setLineDash([120, 16]); ell(0, 160, 70, '#0a1826', ship.color, 6); g.setLineDash([]);
    ell(0, 120, 52, null, rgba(ship.color, 0.4), 2); ell(0, 70, 30, null, rgba(ship.color, 0.25), 2);
    for (const [x, y] of [[-150, 42], [150, 42], [-180, -8], [180, -8]]) poly(g, [x - 14, y - 12, x + 14, y - 12, x + 18, y + 14, x - 18, y + 14], '#22394a', ship.color, 2);
  });
  ctx.drawImage(pad.c, 84, 302, pad.w, pad.h);
  const bob = Math.sin(clock * 1.8) * 5;
  ctx.save();
  ctx.translate(299, 372 + bob);
  ctx.transform(1, 0.12, -0.12, 0.8, 0, 0);
  if (!owned) ctx.globalAlpha = 0.45;
  drawShip(ship, 0, 0, 220, 0.75, 0.35, clock);
  ctx.restore();

  const speed = ship.speed * (1 + m.speed * 0.08), dmg = ship.dmg * (1 + m.dmg * 0.1), hp = ship.hp + m.hp * 15, magnet = 8 * (1 + m.magnet * 0.15);
  const pct = Math.round((speed - 1) * 100);
  const stats = [['VITESSE', ship.speed / 2.3, speed / 2.3, `${pct >= 0 ? '+' : ''}${pct}%`], ['DÉGÂTS', ship.dmg / 84, dmg / 84, `${Math.round(dmg)} DMG`],
    ['COQUE (PV)', ship.hp / 800, hp / 800, `${hp} PV`], ['AIMANT', 8 / 20, magnet / 20, `${magnet.toFixed(1)}m`]];
  stats.forEach(([name, base, total, label], i) => {
    const y = 549 + i * 31;
    text(ctx, name, 95, y, 18, C.white);
    ctx.fillStyle = '#0a1a28'; ctx.fillRect(203, y - 9, 224, 18);
    ctx.fillStyle = C.emerald; ctx.fillRect(206, y - 6, 218 * Math.min(1, total), 12);
    ctx.fillStyle = '#5fdcf0'; ctx.fillRect(206, y - 6, 218 * Math.min(1, base), 12);
    ctx.fillStyle = '#0a1a28'; for (let k = 1; k < 11; k++) ctx.fillRect(206 + k * 19.8, y - 6, 2, 12);
    ctx.strokeStyle = '#3f8ba0'; ctx.lineWidth = 1.5; ctx.strokeRect(203, y - 9, 224, 18);
    text(ctx, label, 503, y, 18, pct < 0 && i === 0 ? '#ff7a70' : '#5ff0a0', { align: 'right' });
  });
  if (owned) {
    panel(118, 669, 362, 30, C.cyan, { cut: 4, line: 0.4, glow: 3 });
    text(ctx, ship.perk.toUpperCase(), 299, 685, 14, '#8fd6e6', { align: 'center', max: 346 });
  } else neonButton(`DÉBLOQUER (${fmt(ship.cost)} CRÉDITS)`, 118, 666, 362, 36, C.gold, () => buyShip(save.ship), { enabled: save.credits >= ship.cost, size: 17, icon: 'coin' });
}
function drawMetaPanel() {
  panel(582, 170, 710, 456, '#3f8ba0', { cut: 14, tint: 0.08, glow: 2, line: 0.6 });
  META.forEach((m, i) => {
    const x = 604 + i % 2 * 346, y = 202 + Math.floor(i / 2) * 142, lvl = save.meta[m.id], full = lvl >= m.max, cost = metaCost(m);
    panel(x, y, 320, 116, m.color, { cut: 10, frame: true, tint: 0.24 });
    icon(m.icon, x + 56, y + 58, 78, m.color, 7);
    text(ctx, m.name, x + 109, y + 27, 21, C.white, { max: 200 });
    for (let k = 0; k < m.max; k++) {
      const dx = x + 115 + k * 13.8, dy = y + 53;
      poly(ctx, [dx, dy - 6, dx + 6, dy, dx, dy + 6, dx - 6, dy], k < lvl ? m.color : null, rgba(m.color, k < lvl ? 1 : 0.55), 1.2);
    }
    text(ctx, `Nv ${lvl}/${m.max}`, x + 308, y + 53, 14, '#a8b8c4', { align: 'right' });
    ctx.fillStyle = rgba(m.color, 0.4); ctx.fillRect(x + 109, y + 69, 198, 1);
    if (!full) { text(ctx, fmt(cost), x + 109, y + 92, 19, '#ffd257'); icon('coin', x + 109 + ctx.measureText(fmt(cost)).width + 14, y + 91, 17, C.gold, 2); }
    neonButton(full ? 'MAX' : m.id === 'drone' && !lvl ? 'DÉBLOQUER' : 'AMÉLIORER', x + 206, y + 77, 102, 29, m.color, () => {
      save.credits -= cost; save.meta[m.id]++; audio.play('buy'); persist();
    }, { enabled: !full && save.credits >= cost, size: 15, cut: 5 });
  });
}

/* --- Vaisseaux (maquette 6) --- */
function drawShips() {
  menuBackground();
  const title = () => {
    titleBracket(328, 1016, 40, 72, '#58c4dc');
    displayText('VAISSEAUX DISPONIBLES', 672, 70, 27, C.ice, { align: 'center', glow: C.cyan });
    text(ctx, '3 CHÂSSIS DE COMBAT DÉBLOCABLES', 672, 109, 22, '#74c7dc', { align: 'center' });
  };
  const column = (s, i) => {
      const cx = 255 + i * 417, owned = save.owned[i], active = save.ship === i && owned;
      ctx.strokeStyle = rgba(s.color, 0.35); ctx.lineWidth = 5;
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(cx, 330, 148, clock * 0.15 + k * TAU / 4, clock * 0.15 + k * TAU / 4 + 1.2); ctx.stroke(); }
      circle(ctx, cx, 330, 130, null, rgba(s.color, 0.2), 2);
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        poly(ctx, [cx + a * 104, 330 + b * 104, cx + a * 134, 330 + b * 138, cx + a * 178, 330 + b * 138], null, rgba(s.color, 0.5), 2, false); circle(ctx, cx + a * 104, 330 + b * 104, 4, s.color);
      }
      if (!owned) ctx.globalAlpha = 0.6;
      drawShip(s, cx, 328, 320, 0, 0.5, clock);
      ctx.globalAlpha = 1;
      displayText(s.name, cx, 550, 22, s.color, { align: 'center', glow: s.glow });
      text(ctx, s.role, cx, 583, 20, rgba(s.color, 0.85), { align: 'center' });
      ['VITESSE:', 'DÉGÂTS:', 'COQUE:'].forEach((name, k) => {
        const y = 612 + k * 24;
        text(ctx, name, cx - 152, y, 16, C.white);
        ctx.strokeStyle = s.color; ctx.lineWidth = 1.5; ctx.strokeRect(cx - 79, y - 8, 168, 16);
        for (let n = 0; n < 10; n++) { ctx.fillStyle = n < s.bars[k] ? s.color : rgba(s.color, 0.15); ctx.fillRect(cx - 76 + n * 16.3, y - 5, 14, 10); }
        text(ctx, [s.speedLabel, s.dmg, `${s.hp} PV`][k], cx + 99, y, 16, k === 0 && s.speed < 1 ? '#ff6a60' : s.color, { weight: 700 });
      });
      text(ctx, s.perk, cx, 683, 14.5, C.white, { align: 'center', max: 330 });
      neonButton(active ? 'ACTIF' : owned ? 'SÉLECTIONNER' : `DÉBLOQUER (${fmt(s.cost)})`, cx - 105, 699, 210, 32, s.color,
        () => { if (owned) { save.ship = i; persist(); audio.play('select'); } else buyShip(i); }, { size: 16, enabled: !active && (owned || save.credits >= s.cost), icon: owned ? null : 'coin' });
  };
  const bank = () => { text(ctx, fmt(save.credits), 1262, 60, 24, '#ffd257', { align: 'right', weight: 700 }); icon('coin', 1282, 59, 24, C.gold); };
  const columns = SHIPS.map((s, i) => () => column(s, i));
  const zone = i => [[65 + i * 417, 165, 380, 575], columns[i]];
  compose([title, ...columns, backButton, bank], [
    [[[30, 30, 190, 62], backButton], [[1110, 30, 210, 62], bank]], [[[300, 25, 744, 110], title]], [zone(0), zone(1)], [zone(2)]
  ]);
}
function backButton() { neonButton('HANGAR', 40, 40, 130, 38, C.cyan, goHangar, { icon: 'prev', size: 17 }); }

/* --- Bestiaire (maquette 7) --- */
function drawBestiary() {
  menuBackground();
  const title = () => {
    titleBracket(350, 994, 28, 84, '#58c4dc');
    displayText('BESTIAIRE DES ENNEMIS', 672, 57, 26, C.ice, { align: 'center', glow: C.cyan });
    text(ctx, "4 ARCHÉTYPES GÉOMÉTRIQUES DE L'ESSAIM", 672, 97, 22, '#74c7dc', { align: 'center' });
  };
  const entry = (type, i) => {
      const e = ENEMIES[type], x = 70 + i % 2 * 626, y = 152 + Math.floor(i / 2) * 301, c = e.color;
      panel(x, y, 578, 254, c, { cut: 16, frame: true, tint: 0.14 });
      const cx = x + 132, cy = y + 128;
      if (type === 'swarm') {
        for (let k = 0; k < 7; k++) {
          const a = k / 7 * TAU + clock * 0.2, px = cx + Math.cos(a) * 80, py = cy + Math.sin(a) * 74;
          lightning(cx, cy, px, py, c, 0.8, 5); blit(enemySprite('swarm', 18, false), px, py);
        }
        blit(enemySprite('swarm', 28, false), cx, cy);
      } else if (type === 'hunter') {
        const f = flameSprite(c);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(0.8); ctx.drawImage(f.c, -34, 26, 68, 110 + Math.sin(clock * 30) * 8); ctx.restore();
        blit(enemySprite('hunter', 62, false), cx + 8, cy - 8, 0.8);
      } else blit(enemySprite(type, type === 'tank' ? 88 : 80, false), cx, cy, type === 'tank' ? clock * 0.25 : Math.sin(clock) * 0.12);
      const tx = x + 265;
      displayText(e.name, tx + 3, y + 43, 24, mix(c, '#ffffff', 0.25), { glow: c });
      text(ctx, e.sub, tx, y + 76, 19, rgba(c, 0.9));
      ctx.fillStyle = rgba(c, 0.5); ctx.fillRect(tx, y + 100, 284, 1.5); ctx.fillRect(tx + 158, y + 118, 1.5, 50);
      icon('heart', tx + 12, y + 128, 21, c, 2); text(ctx, `PV: ${e.hp}`, tx + 34, y + 128, 19, C.white);
      icon('run', tx + 12, y + 157, 23, c, 2); text(ctx, e.speedLabel, tx + 34, y + 157, 18, C.white, { weight: 700, max: 118 });
      text(ctx, 'Danger:', tx + 172, y + 128, 19, C.white);
      for (let k = 0; k < 5; k++) { ctx.save(); ctx.translate(tx + 182 + k * 23, y + 157); poly(ctx, regular(5, 10.5, -Math.PI / 2, 4.4), k < e.danger ? c : null, c, 1.4); ctx.restore(); }
      e.text.forEach((line, k) => text(ctx, line, tx, y + 195 + k * 24, 18, C.white, { weight: 400, max: 292 }));
  };
  const types = Object.keys(ENEMIES), entries = types.map((type, i) => () => entry(type, i));
  compose([title, ...entries, backButton], [
    [[[30, 30, 665, 58], backButton]], [[[340, 20, 665, 100], title]],
    ...entries.map((draw, i) => [[[60 + i % 2 * 626, 142 + Math.floor(i / 2) * 301, 598, 278], draw]])
  ]);
}

/* --- Level-up (maquette 2) --- */
function drawLevelUp() {
  dim(0.72);
  const title = () => {
    const deco = sprite('lvdeco', 900, 130, g => {
      g.translate(450, 20); g.shadowColor = C.cyan; g.shadowBlur = 12 * view.scale;
      for (const s of [-1, 1]) {
        g.save(); g.scale(s, 1);
        const fade = g.createLinearGradient(80, 0, 430, 0); fade.addColorStop(0, C.ice); fade.addColorStop(1, 'rgba(0,243,255,0)');
        poly(g, [78, 73, 192, 73, 234, 27, 430, 27], null, fade, 3.5, false); poly(g, [206, 73, 240, 36, 360, 36], null, fade, 1.5, false);
        poly(g, [84, 78, 112, 78, 106, 86, 78, 86], C.cyan); poly(g, [118, 78, 142, 78, 136, 86, 112, 86], rgba(C.cyan, 0.4));
        g.restore();
      }
      poly(g, [-74, 81, -58, 64, 58, 64, 74, 81, 58, 98, -58, 98], '#0e2c3e', '#4fb8cc', 2);
    });
    ctx.drawImage(deco.c, 222, 60, deco.w, deco.h);
    neonText('LEVEL UP!', 672, 107, 74, '#6fe8f8', { glow: C.cyan });
    text(ctx, `NIVEAU ${run.level - run.pending}`, 672, 162, 21, C.white, { align: 'center' });
    text(ctx, 'CHOISISSEZ UNE AMÉLIORATION POUR CONTINUER', 672, 207, 21, '#9cc6d6', { align: 'center', weight: 400 });
  };
  const footer = () => {
    text(ctx, 'APPUYEZ SUR [1], [2], [3] OU CLIQUEZ POUR CHOISIR', 672, 664, 17, '#8fb4c4', { align: 'center' });
    neonButton(`REROLL (${REROLL_COST} CREDITS)`, 567, 687, 210, 34, C.orange, reroll, { enabled: run.credits >= REROLL_COST, size: 16, icon: 'dice' });
    icon('coin', 800, 704, 20, C.gold, 3); text(ctx, fmt(run.credits), 816, 705, 18, C.gold);
  };
  const cards = run.cards.map((card, i) => () => drawCard(card, i));
  const zone = i => [[216 + i * 309, 250, 294, 390], cards[i]];
  compose([title, ...cards, footer], [
    [[[372, 40, 600, 190], title]], [zone(0), zone(1)], [zone(2)], [[[430, 645, 484, 85], footer]]
  ]);
}
function wrap(str, max) {
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) { lines.push(line); line = word; } else line = next;
  }
  lines.push(line);
  return lines;
}
function drawCard(card, i) {
  const w = 262, h = 354, x = 232 + i * 309, rar = RARITY[card.rarity], c = rar.color, maxed = isMaxed(card);
  const b = button(x, 265, w, h, () => chooseCard(i));
  const enter = clamp((stateTime - i * 0.06) * 6, 0, 1), y = 265 + (1 - enter) * 40 - (b.hot ? 8 : 0), cx = x + w / 2, level = run.levels[card.id];
  ctx.globalAlpha = enter;
  if (b.hot) glow(cx, y + h / 2, 330, c, 0.4 * enter);
  ctx.globalAlpha = enter;
  panel(x, y, w, h, c, { cut: 18, frame: true, tint: b.hot ? 0.34 : 0.22, glow: 14, lw: 2.5 });
  ctx.strokeStyle = rgba(c, 0.35); ctx.lineWidth = 1.2; ctx.strokeRect(x + 14, y + 14, w - 28, h - 28);
  if (card.rarity === 'epic') { lightning(x - 4, y + 60, x - 4, y + h - 60, c, 1.2, 7); lightning(x + w + 4, y + 50, x + w + 4, y + h - 80, c, 1.2, 7); }
  text(ctx, `[${i + 1}]`, x + 24, y + 28, 15, rgba(c, 0.9));
  // Partenaire de fusion, en haut à droite (coloré s'il est déjà possédé).
  const evo = EVOLUTIONS.find(v => v.weapon === card.id || v.passive === card.id);
  if (evo && !run.evo[evo.weapon]) {
    const mate = CARDS.find(q => q.id === (evo.weapon === card.id ? evo.passive : evo.weapon)), has = run.levels[mate.id] > 0;
    icon(evo.icon, x + w - 36, y + 34, 27, evo.color, 3); text(ctx, '=', x + w - 62, y + 32, 17, C.white, { align: 'center' });
    text(ctx, '+', x + w - 108, y + 32, 17, C.white, { align: 'center' });
    icon(mate.icon, x + w - 86, y + 34, 25, has ? C.emerald : '#7d93a3', 1);
  }
  icon(card.icon, cx, y + 90, 112, c, 10);
  text(ctx, card.name, cx, y + 174, 24, mix(c, '#ffffff', 0.2), { align: 'center', weight: 700, max: w - 44 });
  ctx.font = `400 15px ${FONT}`;
  wrap(maxed ? 'SYSTÈME AU MAXIMUM, ÉNERGIE REDIRIGÉE VERS LES ARMES' : card.desc, w - 46).forEach((l, k) => text(ctx, l, cx, y + 203 + k * 17, 15, C.white, { align: 'center', weight: 400 }));
  if (card.max === Infinity) bar(x + 30, y + 256, w - 60, 10, run.p.hp / run.p.max, mix(c, '#000000', 0.3), c);
  else bar(x + 30, y + 256, w - 60, 10, Math.min(1, (level + (maxed ? 0 : 1)) / card.max), mix(c, '#000000', 0.3), c);
  text(ctx, card.max === Infinity ? 'PV ACTUELS' : maxed ? 'NIVEAU MAX' : `NIVEAU ${level} > ${level + 1}`, cx, y + 280, 13, '#9fb6c4', { align: 'center' });
  ctx.font = `600 14px ${FONT}`;
  wrap(maxed ? OVERLOAD : card.bonus(level + 1), w - 40).forEach((l, k) => text(ctx, l, cx, y + 301 + k * 16, 14, '#62e88a', { align: 'center' }));
  poly(ctx, [cx - 54, y + h - 2, cx - 42, y + h - 14, cx + 42, y + h - 14, cx + 54, y + h - 2, cx + 42, y + h + 10, cx - 42, y + h + 10], c, mix(c, '#ffffff', 0.5), 1.5);
  text(ctx, rar.name, cx, y + h - 1, 16, '#101624', { align: 'center', weight: 700 });
  ctx.globalAlpha = 1;
}

/* --- Pause --- */
function drawPause() {
  dim(0.8);
  const title = () => neonText('PAUSE', 672, 78, 62, '#6fe8f8', { glow: C.cyan });
  const menu = () => {
    panel(70, 150, 400, 420, C.cyan, { cut: 18, frame: true, tint: 0.1 });
    neonButton('REPRENDRE', 110, 186, 320, 72, C.cyan, resumeGame, { size: 25, icon: 'play' });
    neonButton(`SUIVI SOURIS : ${save.follow ? 'OUI' : 'NON'}`, 110, 276, 320, 62, C.blue, () => { save.follow = !save.follow; audio.play('click'); persist(); }, { size: 21 });
    [['MUSIQUE', 'musicOff', 110], ['EFFETS', 'sfxOff', 278]].forEach(([label, key, x]) => {
      const on = !save.muted && !save[key];
      neonButton(`${label} : ${on ? 'OUI' : 'NON'}`, x, 356, 152, 62, on ? C.blue : C.magenta, () => toggleChannel(key), { size: 18 });
    });
    neonButton('ABANDONNER LA MISSION', 110, 468, 320, 62, C.magenta, finishRun, { size: 21 });
  };
  const recipes = () => {
    panel(510, 150, 764, 490, '#a970ff', { cut: 18, frame: true, tint: 0.1 });
    text(ctx, "FUSIONS D'ARMES", 892, 184, 28, '#e2c8ff', { align: 'center', weight: 700 });
    text(ctx, `ARME AU NIVEAU ${EVO_LEVEL} + PASSIF POSSÉDÉ = ARME ULTIME`, 892, 214, 18, '#b9a8d0', { align: 'center' });
    EVOLUTIONS.forEach((v, i) => drawRecipe(v, 530, 238 + i * 131));
  };
  const help = () => {
    text(ctx, 'ZQSD / WASD / FLÈCHES : PILOTER    CLIC MAINTENU OU DOIGT : SUIVRE', 672, 682, 19, '#8fb4c4', { align: 'center' });
    text(ctx, `${run.ship.id === 'viper' ? 'ESPACE : DASH    ' : ''}ÉCHAP : PAUSE    M : SON`, 672, 712, 19, '#8fb4c4', { align: 'center' });
  };
  compose([title, menu, recipes, help], [
    [[[372, 20, 600, 120], title]], [[[55, 135, 430, 450], menu]], [[[495, 135, 794, 520], recipes]], [[[340, 662, 664, 70], help]]
  ]);
}
// Une recette : arme (niveau requis) + passif = fusion, avec l'état de chaque ingrédient.
function drawRecipe(v, x, y) {
  const weapon = CARDS.find(c => c.id === v.weapon), passive = CARDS.find(c => c.id === v.passive), done = Boolean(run.evo[v.weapon]);
  const level = run.levels[v.weapon], okWeapon = level >= EVO_LEVEL, okPassive = run.levels[v.passive] > 0;
  panel(x, y, 724, 120, v.color, { cut: 10, tint: done ? 0.34 : 0.14, glow: done ? 14 : 4, line: done ? 1 : 0.6 });
  const part = (card, cx, ok, label) => {
    const color = ok ? C.emerald : '#8aa2b2';
    icon(card.icon, cx, y + 42, 54, ok ? RARITY[card.rarity].color : '#7890a0', ok ? 6 : 1);
    text(ctx, card.name, cx, y + 84, 16, C.white, { align: 'center', max: 146 });
    text(ctx, label, cx + (ok ? 9 : 0), y + 104, 16, color, { align: 'center', weight: 700 });
    if (ok) icon('check', cx - ctx.measureText(label).width / 2 - 5, y + 103, 15, C.emerald, 1);
  };
  part(weapon, x + 84, okWeapon, `NIVEAU ${Math.min(level, EVO_LEVEL)}/${EVO_LEVEL}`);
  text(ctx, '+', x + 166, y + 46, 34, C.white, { align: 'center', weight: 700 });
  part(passive, x + 248, okPassive, okPassive ? 'POSSÉDÉ' : 'MANQUANT');
  text(ctx, '=', x + 334, y + 46, 34, C.white, { align: 'center', weight: 700 });
  icon(v.icon, x + 390, y + 58, 74, v.color, done ? 12 : 4);
  text(ctx, v.name, x + 440, y + 26, 20, mix(v.color, '#ffffff', 0.35), { weight: 700, max: 272 });
  ctx.font = `400 17px ${FONT}`;
  wrap(v.desc, 270).slice(0, 3).forEach((line, k) => text(ctx, line, x + 440, y + 50 + k * 19, 17, C.white, { weight: 400 }));
  text(ctx, done ? 'FUSION ACTIVE' : okWeapon && okPassive ? 'PRÊTE : PROCHAIN NIVEAU OU COFFRE' : 'EN ATTENTE', x + 440, y + 105, 16, done || (okWeapon && okPassive) ? C.gold : '#8aa2b2', { weight: 700, max: 272 });
}

/* --- Coffre néon et fusion --- */
function drawReward() {
  dim(0.8);
  const w = run.reward, fusion = w.kind === 'fusion', color = fusion ? w.items[0].color : C.gold;
  const body = () => {
    const open = clamp((stateTime - REWARD_OPEN) / 0.35, 0, 1), cx = 672, cy = 300;
    // Rayons tournants
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(clock * (reducedMotion ? 0.05 : 0.35));
    for (let i = 0; i < 14; i++) {
      ctx.rotate(TAU / 14);
      const len = 180 + open * 260, grad = ctx.createLinearGradient(0, 0, 0, -len);
      grad.addColorStop(0, rgba(color, 0.12 + open * 0.2)); grad.addColorStop(1, rgba(color, 0));
      poly(ctx, [0, 0, -30 - open * 24, -len, 30 + open * 24, -len], grad);
    }
    ctx.restore();
    glow(cx, cy, 170 + open * 130, color, 0.5);
    const shakeX = w.opened || reducedMotion ? 0 : Math.sin(stateTime * 70) * stateTime * 8, big = w.opened ? 1 + (1 - open) * 0.35 : 1 + stateTime * 0.12;
    blit(centered(`big${w.kind}${color}`, 250, g => {
      g.scale(1.5, 1.5); g.shadowColor = color; g.shadowBlur = 16 * view.scale; ICONS[fusion ? w.items[0].icon : 'chest'](g, color);
    }), cx + shakeX, cy, 0, big);
    if (w.opened && open < 1) glow(cx, cy, 420, '#ffffff', (1 - open) * (reducedMotion ? 0.2 : 0.7));
    neonText(fusion ? "FUSION D'ARME !" : 'COFFRE NÉON', cx, 122, 62, mix(color, '#ffffff', 0.25), { glow: color });

    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const q of w.sparks) {
      ctx.globalAlpha = Math.min(1, q.life); ctx.strokeStyle = q.color; ctx.lineWidth = q.size;
      ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 0.03, q.y - q.vy * 0.03); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (!w.opened) return;

    // Gains révélés un par un
    w.items.forEach((item, i) => {
      const k = clamp((stateTime - REWARD_OPEN - 0.15 - i * 0.22) * 5, 0, 1), width = item.evo ? 480 : 226;
      if (!k) return;
      const total = w.items.reduce((sum, q) => sum + (q.evo ? 480 : 226) + 14, -14), x = cx - total / 2 + w.items.slice(0, i).reduce((sum, q) => sum + (q.evo ? 480 : 226) + 14, 0), y = 420 + (1 - k) * 40;
      ctx.globalAlpha = k;
      panel(x, y, width, 164, item.color, { cut: 13, frame: true, tint: 0.28, glow: 12 });
      icon(item.icon, x + width / 2, y + 42, 58, item.color, 8);
      text(ctx, item.name, x + width / 2, y + 92, 21, C.white, { align: 'center', weight: 700, max: width - 20 });
      text(ctx, item.level || '', x + width / 2, y + 117, 17, mix(item.color, '#ffffff', 0.4), { align: 'center', weight: 700 });
      text(ctx, item.sub, x + width / 2, y + 142, 17, '#62e88a', { align: 'center', max: width - 20 });
      ctx.globalAlpha = 1;
    });
    if (w.credits) { text(ctx, `+${fmt(w.credits)} CRÉDITS`, cx + 14, 622, 28, C.gold, { align: 'center', weight: 700 }); icon('coin', cx - ctx.measureText(`+${fmt(w.credits)} CRÉDITS`).width / 2 - 14, 621, 30, C.gold); }
    if (stateTime > REWARD_OPEN + 0.6) {
      panel(cx - 150, 654, 300, 60, C.cyan, { cut: 12, tint: 0.35, frame: true });
      text(ctx, 'CONTINUER', cx, 685, 26, C.white, { align: 'center', weight: 700 });
    }
  };
  button(0, 0, view.w, view.h, closeReward);   // toucher n'importe où suffit
  const wide = run.reward.items.reduce((sum, q) => sum + (q.evo ? 494 : 240), 30), width = Math.max(720, wide);
  compose([body], [[[[672 - width / 2, 70, width, 660], body]]]);
}

/* --- Défis --- */
function drawChallenges() {
  menuBackground();
  const title = () => {
    titleBracket(400, 944, 24, 76, C.gold);
    displayText('DÉFIS', 672, 56, 28, '#ffe28a', { align: 'center', glow: C.gold });
    text(ctx, `${CHALLENGES.filter(isComplete).length} / ${CHALLENGES.length} RÉUSSIS`, 672, 94, 21, '#d8c48a', { align: 'center' });
  };
  const bank = () => { text(ctx, fmt(save.credits), 1262, 60, 24, '#ffd257', { align: 'right', weight: 700 }); icon('coin', 1282, 59, 24, C.gold); };
  const rows = CHALLENGES.map((c, i) => () => drawChallenge(c, 34 + i % 2 * 644, 126 + Math.floor(i / 2) * 122));
  compose([title, ...rows, backButton, bank], [
    [[[30, 30, 190, 62], backButton], [[1110, 30, 210, 62], bank]], [[[380, 15, 584, 100], title]],
    ...rows.map((draw, i) => [[[24 + i % 2 * 644, 118 + Math.floor(i / 2) * 122, 652, 122], draw]])
  ]);
}
function drawChallenge(c, x, y) {
  const value = Math.min(c.value(), c.goal), done = isComplete(c), claimed = Boolean(save.claimed[c.id]);
  const show = c.time ? fmtTime : fmt;
  panel(x, y, 632, 108, claimed ? '#5b8a78' : c.color, { cut: 11, tint: done && !claimed ? 0.32 : 0.15, glow: done && !claimed ? 14 : 4 });
  icon(c.icon, x + 52, y + 54, 60, claimed ? '#7fb8a2' : c.color, 5);
  text(ctx, c.name, x + 100, y + 26, 23, C.white, { weight: 700, max: 350 });
  text(ctx, c.desc, x + 100, y + 53, 19, '#b9ccd8', { weight: 400, max: 350 });
  bar(x + 100, y + 73, 230, 19, value / c.goal, mix(c.color, '#000000', 0.35), c.color);
  text(ctx, `${show(value)} / ${show(c.goal)}`, x + 340, y + 83, 17, C.white, { max: 112 });
  if (claimed) { icon('check', x + 541, y + 40, 36, C.emerald, 5); text(ctx, 'OBTENU', x + 541, y + 78, 19, C.emerald, { align: 'center', weight: 700 }); return; }
  text(ctx, `+${fmt(c.reward)}`, x + 533, y + 26, 22, C.gold, { align: 'center', weight: 700 });
  icon('coin', x + 533 + ctx.measureText(`+${fmt(c.reward)}`).width / 2 + 16, y + 25, 21, C.gold, 2);
  neonButton(done ? 'RÉCLAMER' : 'EN COURS', x + 464, y + 45, 154, 50, C.gold, () => claimChallenge(c), { enabled: done, size: 19 });
}

/* --- Fin de mission (maquette 5) --- */
function drawEnd() {
  menuBackground();
  const win = run.over === 'win', accent = win ? C.cyan : C.red;
  const title = () => {
    neonText('MISSION TERMINÉE', 672, 93, 66, '#9ff2ff', { glow: C.cyan });
    const deco = sprite('enddeco' + win, 740, 150, g => {
      g.translate(370, 20); g.shadowColor = accent; g.shadowBlur = 12 * view.scale;
      for (const s of [-1, 1]) { g.save(); g.scale(s, 1); poly(g, [296, 4, 314, 4, 344, 42, 314, 80, 296, 80, 326, 42], C.ice); hatch(g, 214, 88, 6, rgba(accent, 0.6), -1, 20); g.restore(); }
      poly(g, [-276, 80, 276, 80, 206, 113, -206, 113].map((v, i) => i === 0 ? -226 : i === 2 ? 226 : v), mix('#0a1826', accent, 0.25), accent, 2);
    });
    ctx.drawImage(deco.c, 302, 30, deco.w, deco.h);
    text(ctx, win ? (run.overdrive ? 'OVERDRIVE ACCOMPLI - BOSS DÉTRUIT' : 'MISSION ACCOMPLIE - BOSS DÉTRUIT') : run.over === 'quit' ? 'MISSION ABANDONNÉE' : run.overdrive ? 'OVERDRIVE - VAISSEAU DÉTRUIT' : 'VAISSEAU DÉTRUIT', 672, 147, 20, win ? '#a8ecf8' : '#ffb4ae', { align: 'center', max: 380 });
  };
  const stats = () => {
    panel(322, 208, 700, 396, C.cyan, { cut: 20, frame: true, tint: 0.08 });

    // Les valeurs défilent à l'ouverture.
    const k = clamp(stateTime / 1.1, 0, 1), ease = 1 - Math.pow(1 - k, 3), total = earned();
    const rows = [
      ['clock', '#4db8ff', 'TEMPS SURVÉCU :', win ? '12:00 (MAX)' : fmtTime(run.t * ease), win ? `VICTOIRE EN ${fmtTime(run.t)}` : `VAGUE ${run.wave} / ${WAVES}`],
      ['target', '#ff5a52', 'ENNEMIS VAINCUS :', fmt(run.kills * ease), win ? `+${BOSS_BONUS * run.mult} BONUS BOSS` : `+${fmt(Math.floor(run.kills / 10) * run.mult)} CRÉDITS DE PRIME`],
      ['badge', '#a970ff', 'NIVEAU ATTEINT :', `LVL ${run.level}`, ''],
      ['coin', '#ffc83d', 'CRÉDITS GAGNÉS :', `+${fmt(total * ease)}`, `TOTAL EN BANQUE : ${fmt(save.credits)}`]
    ];
    rows.forEach(([ic, col, name, value, sub], i) => {
      const y = 238 + i * 83;
      panel(357, y, 630, 70, col, { cut: 6, tint: 0.28, glow: 4 });
      icon(ic, 398, y + 35, 46, col, 6);
      text(ctx, name, 439, y + 36, 25, C.white);
      text(ctx, value, 970, y + (sub ? 28 : 36), 38, i === 0 ? C.white : mix(col, '#ffffff', 0.45), { align: 'right', weight: 700 });
      if (sub) text(ctx, sub, 970, y + 56, 15, mix(col, '#ffffff', 0.2), { align: 'right' });
    });
    text(ctx, win ? 'RÉSULTAT: OUTPOST SÉCURISÉ' : 'RÉSULTAT: OUTPOST PERDU', 660, 581, 17, win ? '#6fc8dc' : '#ff8a80', { align: 'right' });
    text(ctx, '|', 672, 580, 17, C.dim, { align: 'center' });
    text(ctx, win ? `BONUS DE VICTOIRE : +${fmt(VICTORY_BONUS * run.mult)}` : 'CRÉDITS CONSERVÉS', 684, 581, 17, win ? '#62e88a' : '#ffd257');
  };
  const actions = () => {
    neonButton('REJOUER', 416, 648, 230, 58, C.cyan, () => launch(run.overdrive), { frame: true, size: 27, icon: 'reload', cut: 14 });
    neonButton('HANGAR', 698, 648, 230, 58, C.amber, goHangar, { frame: true, size: 27, icon: 'rocket', cut: 14 });
  };
  compose([title, stats, actions], [
    [[[300, 30, 744, 150], title]], [[[310, 196, 724, 420], stats]], [[[400, 636, 546, 82], actions]]
  ]);
}

/* --- Boucle principale --- */
const SCREENS = { hangar: drawHangar, ships: drawShips, bestiary: drawBestiary, levelup: drawLevelUp, reward: drawReward, challenges: drawChallenges, pause: drawPause, end: drawEnd };
function render() {
  ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.lineJoin = 'round';
  ui.buttons = [];
  if (state === 'play' || state === 'levelup' || state === 'reward' || state === 'pause') { drawWorld(); drawHUD(); }
  if (SCREENS[state]) SCREENS[state]();
  const hot = !pointer.touch && buttonAt(pointer);
  canvas.classList.toggle('pointer', Boolean(hot && hot.enabled));
}

let lastFrame = 0, slowFrames = 0;
function frame(now) {
  const raw = (now - lastFrame) / 1000;
  lastFrame = now;
  const dt = clamp(raw, 0, 1 / 30);
  clock += dt;
  stateTime += dt;
  if (state === 'play') {
    update(dt);
    // Qualité adaptative : réduit la résolution si la machine peine durablement.
    slowFrames = raw > 0.024 && raw < 0.2 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames > 90 && view.quality > 0.55) { view.quality *= 0.82; slowFrames = 0; resize(); }
  }
  if (state === 'reward') updateReward(dt);
  render();
  requestAnimationFrame(frame);
}

function boot() {
  resize();
  canvas.focus();
  requestAnimationFrame(t => { lastFrame = t; frame(t); });
}
boot();
})();
