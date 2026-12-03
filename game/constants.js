const DT = 1 / 30;
const VIEW_W = 800;
const VIEW_H = 560;
const W = 1600;
const H = 1120;
const WALL_PAD = 26;
const MAX_PLAYERS = 6;
const MAX_WAVE = 50;
const PICK_TIMEOUT = 15;
const RECONNECT_GRACE = 180;

const DIFFICULTIES = {
  easy: {
    id: "easy",
    name: "Facile",
    hpMult: 0.72,
    dmgMult: 0.70,
    spdMult: 0.88,
    xpMult: 1.20,
    ranked: false,
    col: "#59b878",
    desc: "Ennemis affaiblis (-30 % dégâts) et +20 % XP. Ne modifie pas l’Elo."
  },
  medium: {
    id: "medium",
    name: "Medium",
    hpMult: 1.0,
    dmgMult: 1.0,
    spdMult: 1.0,
    xpMult: 1.0,
    ranked: false,
    col: "#e5a93c",
    desc: "Équilibrage standard. Ne modifie pas l’Elo."
  },
  ranked: {
    id: "ranked",
    name: "Ranked",
    hpMult: 1.25,
    dmgMult: 1.25,
    spdMult: 1.10,
    xpMult: 0.95,
    ranked: true,
    col: "#e05656",
    desc: "Ennemis renforcés (+25 % PV/dégâts). Seul mode qui modifie ton Elo."
  }
};

const RANKS = [
  { id: 0, name: "Non classé", minElo: 0, col: "#8c8275" },
  { id: 1, name: "Bronze", minElo: 1, col: "#cd7f32" },
  { id: 2, name: "Argent", minElo: 1000, col: "#c0c0c0" },
  { id: 3, name: "Or", minElo: 1300, col: "#ffd166" },
  { id: 4, name: "Platine", minElo: 1600, col: "#45b8b0" },
  { id: 5, name: "Diamant", minElo: 1900, col: "#5b8fd9" },
  { id: 6, name: "Maître", minElo: 2200, col: "#e05656" }
];

function getRankFromElo(elo) {
  const val = Number(elo) || 0;
  if (val <= 0) return 0;
  let rk = 1;
  for (let i = 1; i < RANKS.length; i++) {
    if (val >= RANKS[i].minElo) rk = i;
  }
  return rk;
}

const RARITIES = [
  { id: 0, name: "Commun", mult: 1.0, col: "#b8aea0", weight: 58 },
  { id: 1, name: "Rare", mult: 1.25, col: "#5b8fd9", weight: 27 },
  { id: 2, name: "Épique", mult: 1.5, col: "#b06be8", weight: 11 },
  { id: 3, name: "Légendaire", mult: 1.85, col: "#ff9f1c", weight: 4 }
];

const MAP_THEMES = [
  {
    id: 0, name: "Arène de Braises", wing: "Cour d’Armes & Forges Calcinées",
    waves: "1 – 10", boss: "Colosse de Braise",
    lore: "L’ancienne cour d’armes où la garnison royale tenta de repousser la première marée surgie des sous-sols.",
    bg: "#211c18", tile: [38, 33, 29], border: "#5c4938", accent: "#e5a93c", rift: "#ff7b29"
  },
  {
    id: 1, name: "Canyon de Rouille", wing: "Remparts Éventrés & Lices de Fer",
    waves: "11 – 20", boss: "Faucheur Écarlate",
    lore: "Les murailles brisées du château, jonchées d’armes rouillées et de bannières royales déchirées.",
    bg: "#241815", tile: [45, 29, 25], border: "#753c2e", accent: "#ff7b54", rift: "#e04836"
  },
  {
    id: 2, name: "Sanctuaire Abyssal", wing: "Cryptes Englouties",
    waves: "21 – 30", boss: "Léviathan Astral",
    lore: "Les chapelles souterraines inondées par les eaux noires où les Nécromanciens ont tracé leurs premiers cercles.",
    bg: "#131e26", tile: [22, 36, 46], border: "#2e5c73", accent: "#4cc9f0", rift: "#38b6ff"
  },
  {
    id: 3, name: "Marais Toxique", wing: "Douves & Jardins Alchimiques",
    waves: "31 – 40", boss: "Matriarche Virulente",
    lore: "Les anciens jardins d’apothicaires du château, rongés par les spores et les fioles brisées.",
    bg: "#162118", tile: [26, 41, 29], border: "#3d6b43", accent: "#7ae582", rift: "#52d66b"
  },
  {
    id: 4, name: "Citadelle d'Obsidienne", wing: "Donjon Royal & Salle du Trône",
    waves: "41 – 50", boss: "Seigneur du Néant",
    lore: "Le cœur du château : la rosace rituelle fracturée d’où les entités de l’abîme continuent d’affluer.",
    bg: "#1a1322", tile: [33, 24, 44], border: "#613f80", accent: "#c77dff", rift: "#b54cff"
  }
];

// Obstacles du château (la rosace centrale en 800, 560 reste dégagée)
const MAP_OBSTACLES = [
  // 4 Piliers de confinement brisés autour du cercle rituel central
  { id: "p1", shape: "circle", kind: "rune_pillar", x: 615, y: 415, r: 26 },
  { id: "p2", shape: "circle", kind: "rune_pillar", x: 985, y: 415, r: 26 },
  { id: "p3", shape: "circle", kind: "rune_pillar", x: 615, y: 705, r: 26 },
  { id: "p4", shape: "circle", kind: "rune_pillar", x: 985, y: 705, r: 26 },

  // 4 Murs de remparts effondrés dans les ailes
  { id: "w1", shape: "rect", kind: "ruin_wall", x: 340, y: 265, w: 135, h: 34 },
  { id: "w2", shape: "rect", kind: "ruin_wall", x: 1125, y: 265, w: 135, h: 34 },
  { id: "w3", shape: "rect", kind: "ruin_wall", x: 340, y: 821, w: 135, h: 34 },
  { id: "w4", shape: "rect", kind: "ruin_wall", x: 1125, y: 821, w: 135, h: 34 },

  // 2 Contreforts latéraux est/ouest
  { id: "w5", shape: "rect", kind: "ruin_wall", x: 245, y: 495, w: 34, h: 130 },
  { id: "w6", shape: "rect", kind: "ruin_wall", x: 1321, y: 495, w: 34, h: 130 },

  // 4 Braseros de pierre aux quatre coins de la salle
  { id: "b1", shape: "circle", kind: "brazier", x: 205, y: 175, r: 22 },
  { id: "b2", shape: "circle", kind: "brazier", x: 1395, y: 175, r: 22 },
  { id: "b3", shape: "circle", kind: "brazier", x: 205, y: 945, r: 22 },
  { id: "b4", shape: "circle", kind: "brazier", x: 1395, y: 945, r: 22 }
];

const CLASSES = [
  {
    id: 0, name: "Recrue", passive: "Polyvalent",
    bonus: "+12 % dégâts, +10 % PV max et +18 % XP",
    apply: s => { s.dmg *= 1.12; s.maxHp += 10; s.hp += 10; s.xpMult *= 1.18; }
  },
  {
    id: 1, name: "Chevalier", passive: "Rempart",
    bonus: "+45 PV max, +18 % armure et +1 lame orbitale",
    apply: s => { s.maxHp += 45; s.hp += 45; s.armor = Math.min(0.75, s.armor + 0.18); s.orb += 1; }
  },
  {
    id: 2, name: "Ninja", passive: "Frappe chirurgicale",
    bonus: "+22 % vitesse, +18 % critique et esquive rapide",
    apply: s => { s.speed *= 1.22; s.crit += 0.18; s.dashCd *= 0.72; }
  },
  {
    id: 3, name: "Viking", passive: "Fureur sanglante",
    bonus: "+25 % dégâts, +5 % vol de vie et +25 PV max",
    apply: s => { s.dmg *= 1.25; s.lifesteal += 0.05; s.maxHp += 25; s.hp += 25; }
  },
  {
    id: 4, name: "Mage", passive: "Arcanes instables",
    bonus: "+1 projectile, +2 ricochets et onde de choc niv.1",
    apply: s => { s.multi += 1; s.bounce += 2; s.nova += 1; }
  },
  {
    id: 5, name: "Cyborg", passive: "Systèmes actifs",
    bonus: "+1 drone autonome, +20 % cadence et +2 perforation",
    apply: s => { s.drone += 1; s.rate *= 1.20; s.pierce += 2; }
  },
  {
    id: 6, name: "Paladin", passive: "Aura bénie",
    bonus: "+3,0 PV/s régénération, +35 PV max et réanimation ×2",
    apply: s => { s.regen += 3.0; s.maxHp += 35; s.hp += 35; s.revivePower += 1.0; }
  },
  {
    id: 7, name: "Cryomancien", passive: "Zéro absolu",
    bonus: "Aura de givre (125 px), ralentit de 42 % et gèle les ennemis",
    apply: s => { s.frostR += 125; s.frostSlow = Math.min(0.72, s.frostSlow + 0.42); s.frostDmg += 22; }
  },
  {
    id: 8, name: "Artificier", passive: "Munitions instables",
    bonus: "Déflagration (55 % PV max) et +25 % vitesse projectiles",
    apply: s => { s.corpseExp += 0.55; s.projSpd *= 1.25; }
  },
  {
    id: 9, name: "Vampire", passive: "Soif éternelle",
    bonus: "+10 % vol de vie, +18 % crit et +18 % vitesse",
    apply: s => { s.lifesteal += 0.10; s.crit += 0.18; s.speed *= 1.18; }
  }
];

const UPGRADES = [
  {
    id: 0, short: "Dégâts",
    desc: m => `+${Math.round(22 * m)} % dégâts (tirs, drones et lames)`,
    apply: (s, m) => { s.dmg *= 1 + 0.22 * m; }
  },
  {
    id: 1, short: "Cadence",
    desc: m => `+${Math.round(12 * m)} % cadence de tir`,
    apply: (s, m) => { s.rate *= 1 + 0.12 * m; }
  },
  {
    id: 2, short: "Salve",
    desc: m => `+${Math.max(1, Math.floor(m))} projectile(s) par tir`,
    apply: (s, m) => { s.multi += Math.max(1, Math.floor(m)); }
  },
  {
    id: 3, short: "Perforation",
    desc: m => `Traverse +${Math.max(1, Math.round(1.2 * m))} ennemi(s) et +14 % dégâts`,
    apply: (s, m) => { s.pierce += Math.max(1, Math.round(1.2 * m)); s.dmg *= 1.14; }
  },
  {
    id: 4, short: "Vélocité",
    desc: m => `+${Math.round(9 * m)} % vitesse de déplacement`,
    apply: (s, m) => { s.speed *= 1 + 0.09 * m; }
  },
  {
    id: 5, short: "Vampirisme",
    desc: m => `+${(2.5 * m).toFixed(1)} % vol de vie et +${Math.round(10 * m)} PV max`,
    apply: (s, m) => {
      s.lifesteal += 0.025 * m;
      const hpAdd = Math.round(10 * m);
      s.maxHp += hpAdd;
      s.hp = Math.min(s.maxHp, s.hp + hpAdd);
    }
  },
  {
    id: 6, short: "Vitalité",
    desc: m => `+${Math.round(30 * m)} PV max et soin immédiat`,
    apply: (s, m) => {
      const add = Math.round(30 * m);
      s.maxHp += add;
      s.hp = Math.min(s.maxHp, s.hp + add);
    }
  },
  {
    id: 7, short: "Lames",
    desc: m => `+${Math.max(1, Math.floor(m))} lame(s), portée +3 px et +8 % dégâts`,
    apply: (s, m) => {
      s.orb += Math.max(1, Math.floor(m));
      s.orbRad += 3;
      s.orbSize += 0.04 * m;
      s.orbDmgMult *= 1 + 0.08 * m;
    }
  },
  {
    id: 8, short: "Armure",
    desc: m => `-${Math.round(9 * m)} % dégâts subis et +10 PV max`,
    apply: (s, m) => {
      s.armor = Math.min(0.70, s.armor + 0.09 * m);
      s.maxHp += 10;
      s.hp = Math.min(s.maxHp, s.hp + 10);
    }
  },
  {
    id: 9, short: "Critique",
    desc: m => `+${Math.round(10 * m)} % chance critique et +${(0.30 * m).toFixed(2)}× dégâts crit`,
    apply: (s, m) => { s.crit = Math.min(0.90, s.crit + 0.10 * m); s.critMult += 0.30 * m; }
  },
  {
    id: 10, short: "Onde de choc",
    desc: m => `Nova niv.+${Math.max(1, Math.floor(m))} tous les 5 tirs (rayon + dégâts)`,
    apply: (s, m) => { s.nova += Math.max(1, Math.floor(m)); }
  },
  {
    id: 11, short: "Ricochet",
    desc: m => `+${Math.max(1, Math.floor(1.3 * m))} rebond(s) et +12 % vitesse projectiles`,
    apply: (s, m) => { s.bounce += Math.max(1, Math.floor(1.3 * m)); s.projSpd *= 1.12; }
  },
  {
    id: 12, short: "Aura de givre",
    desc: m => `Rayon +${Math.round(32 * m)} px, ralentit +10 % et dégâts de gel +${Math.round(12 * m)}`,
    apply: (s, m) => {
      s.frostR += Math.round(32 * m);
      s.frostSlow = Math.min(0.68, s.frostSlow + 0.10 * m);
      s.frostDmg += Math.round(12 * m);
    }
  },
  {
    id: 13, short: "Régénération",
    desc: m => `+${(1.5 * m).toFixed(1)} PV régénérés par seconde`,
    apply: (s, m) => { s.regen += 1.5 * m; }
  },
  {
    id: 14, short: "Déflagration",
    desc: m => `Les ennemis explosent (+${Math.round(25 * m)} % PV max en zone)`,
    apply: (s, m) => { s.corpseExp += 0.25 * m; }
  },
  {
    id: 15, short: "Drone",
    desc: m => `+${Math.max(1, Math.floor(m))} drone(s) autonome(s)`,
    apply: (s, m) => { s.drone += Math.max(1, Math.floor(m)); }
  },
  {
    id: 16, short: "Aimant & XP",
    desc: m => `Portée aimant +${Math.round(65 * m)} px et +${Math.round(32 * m)} % XP`,
    apply: (s, m) => { s.magnet += Math.round(65 * m); s.xpMult *= 1 + 0.32 * m; }
  }
];

const COMBOS = [
  {
    id: 0, name: "Mitrailleuse lourde", req: [0, 1],
    desc: "+20 % cadence et +15 % dégâts (plafonné à +45 % dégâts bonus)",
    apply: (s, lvl) => {
      s.rate *= 1.20;
      if (lvl <= 3) s.dmg *= 1.15;
    }
  },
  {
    id: 1, name: "Tempête de lames", req: [7, 1],
    desc: "+1 lame, orbite +8 px, rotation +18 % et dégâts lames ×1,2",
    apply: s => {
      s.orb += 1;
      s.orbRad += 8;
      s.orbSize += 0.10;
      s.orbSpd *= 1.18;
      s.orbDmgMult *= 1.20;
    }
  },
  {
    id: 2, name: "Lames spectrales", req: [7, 3],
    desc: "+1 lame élargie (+10 px portée, taille +12 %) et dégâts lames ×1,25",
    apply: s => {
      s.orb += 1;
      s.orbRad += 10;
      s.orbSize += 0.12;
      s.orbDmgMult *= 1.25;
    }
  },
  {
    id: 3, name: "Faucheuse sanglante", req: [7, 9],
    desc: "Lames critiques (+8 px portée, taille +8 %), +10 % crit et dégâts lames ×1,15",
    apply: s => {
      s.orbRad += 8;
      s.orbSize += 0.08;
      s.orbDmgMult *= 1.15;
      s.crit = Math.min(0.90, s.crit + 0.10);
      s.critMult += 0.25;
    }
  },
  {
    id: 4, name: "Pluie d'acier", req: [2, 11],
    desc: "+1 projectile, +2 ricochets et +18 % vitesse tirs",
    apply: s => { s.multi += 1; s.bounce += 2; s.projSpd *= 1.18; }
  },
  {
    id: 5, name: "Blizzard absolu", req: [12, 10],
    desc: "Aura de givre +50 px, dégâts gel ×1,5 et onde de choc tous les 4 tirs",
    apply: s => { s.frostR += 50; s.frostDmg *= 1.5; s.nova += 1; s.novaEvery = 4; }
  },
  {
    id: 6, name: "Forteresse vivante", req: [6, 8],
    desc: "+60 PV max, +10 % armure et +2,2 PV/s régénération",
    apply: s => { s.maxHp += 60; s.hp += 60; s.armor = Math.min(0.72, s.armor + 0.10); s.regen += 2.2; }
  },
  {
    id: 7, name: "Essaim mortel", req: [15, 14],
    desc: "+1 drone et explosions de cadavres +40 %",
    apply: s => { s.drone += 1; s.corpseExp += 0.40; }
  },
  {
    id: 8, name: "Faucheur vampirique", req: [5, 9],
    desc: "+4 % vol de vie, +10 % crit et +0,35× dégâts critiques",
    apply: s => { s.lifesteal += 0.04; s.crit = Math.min(0.90, s.crit + 0.10); s.critMult += 0.35; }
  },
  {
    id: 9, name: "Éclair cinétique", req: [4, 16],
    desc: "+14 % vitesse, -18 % recharge esquive, +65 px aimant et +20 % XP",
    apply: s => { s.speed *= 1.14; s.dashCd *= 0.82; s.magnet += 65; s.xpMult *= 1.20; }
  },
  {
    id: 10, name: "Bastion immortel", req: [13, 6],
    desc: "+2,5 PV/s régénération et +50 PV max",
    apply: s => { s.regen += 2.5; s.maxHp += 50; s.hp += 50; }
  },
  {
    id: 11, name: "Artillerie orbitale", req: [15, 2],
    desc: "+1 drone autonome et +1 projectile par tir",
    apply: s => { s.drone += 1; s.multi += 1; }
  }
];

const SUPER_COMBOS = [
  {
    id: 0, name: "Apocalypse Cyclone", req: [0, 1],
    desc: "+2 lames, cadence +20 %, rotation +25 % et dégâts lames ×1,4",
    apply: s => { s.orb += 2; s.orbSize += 0.18; s.rate *= 1.20; s.orbSpd *= 1.25; s.orbDmgMult *= 1.4; }
  },
  {
    id: 1, name: "Apocalypse Spectre", req: [0, 2],
    desc: "+2 perforation, +1 lame (+16 px portée), cadence +18 % et dégâts lames ×1,4",
    apply: s => { s.pierce += 2; s.orb += 1; s.orbRad += 16; s.orbSize += 0.18; s.rate *= 1.18; s.orbDmgMult *= 1.4; }
  },
  {
    id: 2, name: "Apocalypse Faucheuse", req: [0, 3],
    desc: "+16 % crit, +0,5× dégâts crit, cadence +18 % et dégâts lames ×1,4",
    apply: s => { s.crit = Math.min(0.90, s.crit + 0.16); s.critMult += 0.5; s.rate *= 1.18; s.orbDmgMult *= 1.4; }
  },
  {
    id: 3, name: "Apocalypse Déluge", req: [0, 4],
    desc: "+2 projectiles, +2 perforation et +20 % cadence",
    apply: s => { s.multi += 2; s.pierce += 2; s.rate *= 1.20; }
  },
  {
    id: 4, name: "Apocalypse Boréal", req: [0, 5],
    desc: "Onde de choc tous les 4 tirs, givre +50 px, cadence +18 % et dégâts gel ×1,5",
    apply: s => { s.nova += 1; s.novaEvery = 4; s.frostR += 50; s.frostDmg *= 1.5; s.rate *= 1.18; }
  },
  {
    id: 5, name: "Apocalypse Citadelle", req: [0, 6],
    desc: "+70 PV max, +10 % armure, +20 % dégâts et +18 % cadence",
    apply: s => { s.maxHp += 70; s.hp += 70; s.armor = Math.min(0.75, s.armor + 0.10); s.dmg *= 1.20; s.rate *= 1.18; }
  },
  {
    id: 6, name: "Apocalypse Essaim", req: [0, 7],
    desc: "+2 drones, +20 % cadence, +18 % dégâts et explosions +45 %",
    apply: s => { s.drone += 2; s.rate *= 1.20; s.dmg *= 1.18; s.corpseExp += 0.45; }
  },
  {
    id: 7, name: "Apocalypse Sanguinaire", req: [0, 8],
    desc: "+4,5 % vol de vie, +16 % crit, +20 % cadence et +18 % dégâts",
    apply: s => { s.lifesteal += 0.045; s.crit = Math.min(0.90, s.crit + 0.16); s.rate *= 1.20; s.dmg *= 1.18; }
  },
  {
    id: 8, name: "Apocalypse Foudre", req: [0, 9],
    desc: "+18 % vitesse, -18 % recharge esquive, +20 % cadence et +20 % vitesse tirs",
    apply: s => { s.speed *= 1.18; s.dashCd *= 0.82; s.rate *= 1.20; s.projSpd *= 1.20; }
  },
  {
    id: 9, name: "Apocalypse Éternel", req: [0, 10],
    desc: "+3,0 PV/s régénération, +60 PV max, +20 % cadence et +18 % dégâts",
    apply: s => { s.regen += 3.0; s.maxHp += 60; s.hp += 60; s.rate *= 1.20; s.dmg *= 1.18; }
  },
  {
    id: 10, name: "Apocalypse Orion", req: [0, 11],
    desc: "+2 drones, +1 projectile, +20 % cadence et +18 % dégâts",
    apply: s => { s.drone += 2; s.multi += 1; s.rate *= 1.20; s.dmg *= 1.18; }
  },
  {
    id: 11, name: "Cyclone Spectre", req: [1, 2],
    desc: "+2 lames géantes, orbite +20 px, taille +28 % et dégâts lames ×1,75",
    apply: s => { s.orb += 2; s.orbRad += 20; s.orbSize += 0.28; s.orbSpd *= 1.25; s.orbDmgMult *= 1.75; }
  },
  {
    id: 12, name: "Cyclone Faucheuse", req: [1, 3],
    desc: "+2 lames, rotation +35 %, +16 % crit et dégâts lames ×1,6",
    apply: s => { s.orb += 2; s.orbSpd *= 1.35; s.orbSize += 0.18; s.orbDmgMult *= 1.6; s.crit = Math.min(0.90, s.crit + 0.16); s.critMult += 0.4; }
  },
  {
    id: 13, name: "Cyclone Déluge", req: [1, 4],
    desc: "+2 lames, +1 projectile, +2 ricochets et dégâts lames ×1,45",
    apply: s => { s.orb += 2; s.orbSpd *= 1.25; s.orbDmgMult *= 1.45; s.multi += 1; s.bounce += 2; }
  },
  {
    id: 14, name: "Cyclone Boréal", req: [1, 5],
    desc: "+2 lames, aura givre +55 px, rotation +30 %, dégâts gel ×1,6 et lames ×1,45",
    apply: s => { s.orb += 2; s.orbSpd *= 1.30; s.orbDmgMult *= 1.45; s.frostR += 55; s.frostDmg *= 1.6; s.nova += 1; }
  },
  {
    id: 15, name: "Cyclone Citadelle", req: [1, 6],
    desc: "+2 lames, +70 PV max, +10 % armure, +2,5 PV/s régén et dégâts lames ×1,5",
    apply: s => { s.orb += 2; s.orbDmgMult *= 1.5; s.maxHp += 70; s.hp += 70; s.armor = Math.min(0.75, s.armor + 0.10); s.regen += 2.5; }
  },
  {
    id: 16, name: "Cyclone Essaim", req: [1, 7],
    desc: "+2 lames, +2 drones, rotation +25 %, explosions +45 % et dégâts lames ×1,45",
    apply: s => { s.orb += 2; s.orbSpd *= 1.25; s.orbDmgMult *= 1.45; s.drone += 2; s.corpseExp += 0.45; }
  },
  {
    id: 17, name: "Cyclone Sanguinaire", req: [1, 8],
    desc: "+2 lames, +4,5 % vol de vie, +14 % crit, rotation +25 % et dégâts lames ×1,5",
    apply: s => { s.orb += 2; s.lifesteal += 0.045; s.crit = Math.min(0.90, s.crit + 0.14); s.orbSpd *= 1.25; s.orbDmgMult *= 1.5; }
  },
  {
    id: 18, name: "Cyclone Foudre", req: [1, 9],
    desc: "+2 lames, +18 % vitesse, -18 % recharge esquive, rotation +40 % et dégâts lames ×1,45",
    apply: s => { s.orb += 2; s.speed *= 1.18; s.dashCd *= 0.82; s.orbSpd *= 1.40; s.orbDmgMult *= 1.45; }
  },
  {
    id: 19, name: "Cyclone Éternel", req: [1, 10],
    desc: "+2 lames, +3,0 PV/s régénération, +60 PV max et dégâts lames ×1,5",
    apply: s => { s.orb += 2; s.regen += 3.0; s.maxHp += 60; s.hp += 60; s.orbDmgMult *= 1.5; }
  },
  {
    id: 20, name: "Cyclone Orion", req: [1, 11],
    desc: "+2 lames, +1 drone, +1 projectile, rotation +25 % et dégâts lames ×1,45",
    apply: s => { s.orb += 2; s.drone += 1; s.multi += 1; s.orbSpd *= 1.25; s.orbDmgMult *= 1.45; }
  },
  {
    id: 21, name: "Spectre Faucheuse", req: [2, 3],
    desc: "+1 lame (+20 px portée, taille +25 %), +16 % crit, +4 % vol de vie et dégâts lames ×1,65",
    apply: s => { s.orb += 1; s.orbRad += 20; s.orbSize += 0.25; s.orbDmgMult *= 1.65; s.crit = Math.min(0.90, s.crit + 0.16); s.lifesteal += 0.04; }
  },
  {
    id: 22, name: "Spectre Déluge", req: [2, 4],
    desc: "+1 lame (+16 px), +2 projectiles, +2 perforation et dégâts lames ×1,45",
    apply: s => { s.orb += 1; s.orbRad += 16; s.orbSize += 0.20; s.orbDmgMult *= 1.45; s.multi += 2; s.pierce += 2; }
  },
  {
    id: 23, name: "Spectre Boréal", req: [2, 5],
    desc: "+1 lame (+16 px), givre +55 px, dégâts gel ×1,6 et dégâts lames ×1,45",
    apply: s => { s.orb += 1; s.orbRad += 16; s.orbSize += 0.20; s.orbDmgMult *= 1.45; s.frostR += 55; s.frostDmg *= 1.6; }
  },
  {
    id: 24, name: "Spectre Citadelle", req: [2, 6],
    desc: "+1 lame (+16 px), +75 PV max, +11 % armure et dégâts lames ×1,5",
    apply: s => { s.orb += 1; s.orbRad += 16; s.orbSize += 0.22; s.orbDmgMult *= 1.5; s.maxHp += 75; s.hp += 75; s.armor = Math.min(0.75, s.armor + 0.11); }
  },
  {
    id: 25, name: "Spectre Essaim", req: [2, 7],
    desc: "+1 lame (+16 px), +2 drones, +2 perforation, explosions +45 % et lames ×1,45",
    apply: s => { s.orb += 1; s.orbRad += 16; s.orbSize += 0.20; s.orbDmgMult *= 1.45; s.drone += 2; s.pierce += 2; s.corpseExp += 0.45; }
  },
  {
    id: 26, name: "Spectre Sanguinaire", req: [2, 8],
    desc: "+1 lame (+16 px), +4,5 % vol de vie, +14 % crit et dégâts lames ×1,5",
    apply: s => { s.orb += 1; s.orbRad += 16; s.orbSize += 0.20; s.lifesteal += 0.045; s.crit = Math.min(0.90, s.crit + 0.14); s.orbDmgMult *= 1.5; }
  },
  {
    id: 27, name: "Spectre Foudre", req: [2, 9],
    desc: "+1 lame (+20 px), +18 % vitesse, -18 % recharge esquive et lames ×1,45",
    apply: s => { s.orb += 1; s.orbRad += 20; s.orbSize += 0.20; s.speed *= 1.18; s.dashCd *= 0.82; s.orbDmgMult *= 1.45; }
  },
  {
    id: 28, name: "Spectre Éternel", req: [2, 10],
    desc: "+1 lame (+16 px), +3,0 PV/s régénération, +60 PV max et lames ×1,5",
    apply: s => { s.orb += 1; s.orbRad += 16; s.orbSize += 0.20; s.regen += 3.0; s.maxHp += 60; s.hp += 60; s.orbDmgMult *= 1.5; }
  },
  {
    id: 29, name: "Spectre Orion", req: [2, 11],
    desc: "+1 lame (+16 px), +1 drone, +1 projectile, +2 perforation et lames ×1,45",
    apply: s => { s.orb += 1; s.orbRad += 16; s.orbSize += 0.20; s.drone += 1; s.multi += 1; s.pierce += 2; s.orbDmgMult *= 1.45; }
  },
  {
    id: 30, name: "Faucheuse Déluge", req: [3, 4],
    desc: "+16 % crit, +0,45× dégâts crit, +2 projectiles, +2 ricochets et +4 % vol de vie",
    apply: s => { s.crit = Math.min(0.90, s.crit + 0.16); s.critMult += 0.45; s.multi += 2; s.bounce += 2; s.lifesteal += 0.04; }
  },
  {
    id: 31, name: "Faucheuse Boréal", req: [3, 5],
    desc: "+16 % crit, givre +55 px, dégâts gel ×1,6, +4 % vol de vie et dégâts lames ×1,4",
    apply: s => { s.crit = Math.min(0.90, s.crit + 0.16); s.critMult += 0.4; s.frostR += 55; s.frostDmg *= 1.6; s.lifesteal += 0.04; s.orbDmgMult *= 1.4; }
  },
  {
    id: 32, name: "Faucheuse Citadelle", req: [3, 6],
    desc: "+5 % vol de vie, +70 PV max et +25 % dégâts globaux",
    apply: s => { s.lifesteal += 0.05; s.maxHp += 70; s.hp += 70; s.dmg *= 1.25; }
  },
  {
    id: 33, name: "Faucheuse Essaim", req: [3, 7],
    desc: "+2 drones, +16 % crit, +0,4× dégâts crit, +4,5 % vol de vie et explosions +45 %",
    apply: s => { s.drone += 2; s.crit = Math.min(0.90, s.crit + 0.16); s.critMult += 0.4; s.lifesteal += 0.045; s.corpseExp += 0.45; }
  },
  {
    id: 34, name: "Faucheuse Sanguinaire", req: [3, 8],
    desc: "+6 % vol de vie, +20 % crit, +0,55× dégâts crit et dégâts lames ×1,5",
    apply: s => { s.lifesteal += 0.06; s.crit = Math.min(0.90, s.crit + 0.20); s.critMult += 0.55; s.orbDmgMult *= 1.5; }
  },
  {
    id: 35, name: "Faucheuse Foudre", req: [3, 9],
    desc: "+18 % vitesse, -20 % recharge esquive, +16 % crit, +0,45× dégâts crit et lames ×1,4",
    apply: s => { s.speed *= 1.18; s.dashCd *= 0.80; s.crit = Math.min(0.90, s.crit + 0.16); s.critMult += 0.45; s.orbDmgMult *= 1.4; }
  },
  {
    id: 36, name: "Faucheuse Éternel", req: [3, 10],
    desc: "+4,5 % vol de vie, +3,0 PV/s régénération, +60 PV max, +14 % crit et lames ×1,4",
    apply: s => { s.lifesteal += 0.045; s.regen += 3.0; s.maxHp += 60; s.hp += 60; s.crit = Math.min(0.90, s.crit + 0.14); s.orbDmgMult *= 1.4; }
  },
  {
    id: 37, name: "Faucheuse Orion", req: [3, 11],
    desc: "+1 drone, +1 projectile, +16 % crit, +0,45× dégâts crit et dégâts lames ×1,4",
    apply: s => { s.drone += 1; s.multi += 1; s.crit = Math.min(0.90, s.crit + 0.16); s.critMult += 0.45; s.orbDmgMult *= 1.4; }
  },
  {
    id: 38, name: "Déluge Boréal", req: [4, 5],
    desc: "+2 projectiles, +3 ricochets, givre +55 px, dégâts gel ×1,5 et onde de choc tous les 4 tirs",
    apply: s => { s.multi += 2; s.bounce += 3; s.frostR += 55; s.frostDmg *= 1.5; s.nova += 1; s.novaEvery = 4; }
  },
  {
    id: 39, name: "Déluge Citadelle", req: [4, 6],
    desc: "+2 projectiles, +2 ricochets, +75 PV max, +10 % armure et +2,5 PV/s régén",
    apply: s => { s.multi += 2; s.bounce += 2; s.maxHp += 75; s.hp += 75; s.armor = Math.min(0.75, s.armor + 0.10); s.regen += 2.5; }
  },
  {
    id: 40, name: "Déluge Essaim", req: [4, 7],
    desc: "+2 drones, +2 projectiles, +2 ricochets et explosions +45 %",
    apply: s => { s.drone += 2; s.multi += 2; s.bounce += 2; s.corpseExp += 0.45; }
  },
  {
    id: 41, name: "Déluge Sanguinaire", req: [4, 8],
    desc: "+2 projectiles, +2 ricochets, +4,5 % vol de vie et +15 % crit",
    apply: s => { s.multi += 2; s.bounce += 2; s.lifesteal += 0.045; s.crit = Math.min(0.90, s.crit + 0.15); }
  },
  {
    id: 42, name: "Déluge Foudre", req: [4, 9],
    desc: "+2 projectiles, +3 ricochets, +18 % vitesse, -18 % recharge esquive et +20 % vitesse tirs",
    apply: s => { s.multi += 2; s.bounce += 3; s.speed *= 1.18; s.dashCd *= 0.82; s.projSpd *= 1.20; }
  },
  {
    id: 43, name: "Déluge Éternel", req: [4, 10],
    desc: "+2 projectiles, +2 ricochets, +3,0 PV/s régénération et +65 PV max",
    apply: s => { s.multi += 2; s.bounce += 2; s.regen += 3.0; s.maxHp += 65; s.hp += 65; }
  },
  {
    id: 44, name: "Déluge Orion", req: [4, 11],
    desc: "+3 projectiles, +2 drones, +3 ricochets et +20 % vitesse tirs",
    apply: s => { s.multi += 3; s.drone += 2; s.bounce += 3; s.projSpd *= 1.20; }
  },
  {
    id: 45, name: "Boréal Citadelle", req: [5, 6],
    desc: "Givre +65 px, dégâts gel ×1,6, +80 PV max, +11 % armure et +3,0 PV/s régén",
    apply: s => { s.frostR += 65; s.frostDmg *= 1.6; s.maxHp += 80; s.hp += 80; s.armor = Math.min(0.75, s.armor + 0.11); s.regen += 3.0; }
  },
  {
    id: 46, name: "Boréal Essaim", req: [5, 7],
    desc: "Givre massif (+65 px), dégâts gel ×1,8 et onde de choc tous les 4 tirs",
    apply: s => { s.frostR += 65; s.frostDmg *= 1.8; s.nova += 2; s.novaEvery = 4; }
  },
  {
    id: 47, name: "Boréal Sanguinaire", req: [5, 8],
    desc: "Givre +60 px, dégâts gel ×1,65, +5 % vol de vie et +15 % crit",
    apply: s => { s.frostR += 60; s.frostDmg *= 1.65; s.lifesteal += 0.05; s.crit = Math.min(0.90, s.crit + 0.15); }
  },
  {
    id: 48, name: "Boréal Foudre", req: [5, 9],
    desc: "Givre +60 px, dégâts gel ×1,6, +18 % vitesse, -18 % recharge esquive et onde de choc tous les 4 tirs",
    apply: s => { s.frostR += 60; s.frostDmg *= 1.6; s.speed *= 1.18; s.dashCd *= 0.82; s.nova += 1; s.novaEvery = 4; }
  },
  {
    id: 49, name: "Boréal Éternel", req: [5, 10],
    desc: "Givre +65 px, dégâts gel ×1,65, +3,2 PV/s régénération et +70 PV max",
    apply: s => { s.frostR += 65; s.frostDmg *= 1.65; s.regen += 3.2; s.maxHp += 70; s.hp += 70; }
  },
  {
    id: 50, name: "Boréal Orion", req: [5, 11],
    desc: "Givre +60 px, dégâts gel ×1,6, +2 drones, +1 projectile et onde de choc tous les 4 tirs",
    apply: s => { s.frostR += 60; s.frostDmg *= 1.6; s.drone += 2; s.multi += 1; s.nova += 1; s.novaEvery = 4; }
  },
  {
    id: 51, name: "Citadelle Essaim", req: [6, 7],
    desc: "+2 drones, +80 PV max, +11 % armure, +3,0 PV/s régén et explosions +50 %",
    apply: s => { s.drone += 2; s.maxHp += 80; s.hp += 80; s.armor = Math.min(0.75, s.armor + 0.11); s.regen += 3.0; s.corpseExp += 0.50; }
  },
  {
    id: 52, name: "Citadelle Sanguinaire", req: [6, 8],
    desc: "+80 PV max, +11 % armure, +5 % vol de vie et +15 % crit",
    apply: s => { s.maxHp += 80; s.hp += 80; s.armor = Math.min(0.75, s.armor + 0.11); s.lifesteal += 0.05; s.crit = Math.min(0.90, s.crit + 0.15); }
  },
  {
    id: 53, name: "Citadelle Foudre", req: [6, 9],
    desc: "+75 PV max, +10 % armure, +18 % vitesse, -18 % recharge esquive et +65 px aimant",
    apply: s => { s.maxHp += 75; s.hp += 75; s.armor = Math.min(0.75, s.armor + 0.10); s.speed *= 1.18; s.dashCd *= 0.82; s.magnet += 65; }
  },
  {
    id: 54, name: "Citadelle Éternel", req: [6, 10],
    desc: "+95 PV max, +12 % armure et +4,2 PV/s régénération",
    apply: s => { s.maxHp += 95; s.hp += 95; s.armor = Math.min(0.75, s.armor + 0.12); s.regen += 4.2; }
  },
  {
    id: 55, name: "Citadelle Orion", req: [6, 11],
    desc: "+80 PV max, +11 % armure, +2 drones, +1 projectile et +2,8 PV/s régén",
    apply: s => { s.maxHp += 80; s.hp += 80; s.armor = Math.min(0.75, s.armor + 0.11); s.drone += 2; s.multi += 1; s.regen += 2.8; }
  },
  {
    id: 56, name: "Essaim Sanguinaire", req: [7, 8],
    desc: "+2 drones, +5 % vol de vie, +15 % crit et explosions +50 %",
    apply: s => { s.drone += 2; s.lifesteal += 0.05; s.crit = Math.min(0.90, s.crit + 0.15); s.corpseExp += 0.50; }
  },
  {
    id: 57, name: "Essaim Foudre", req: [7, 9],
    desc: "+2 drones, +18 % vitesse, -18 % recharge esquive, +65 px aimant et explosions +45 %",
    apply: s => { s.drone += 2; s.speed *= 1.18; s.dashCd *= 0.82; s.magnet += 65; s.corpseExp += 0.45; }
  },
  {
    id: 58, name: "Essaim Éternel", req: [7, 10],
    desc: "+2 drones, +3,2 PV/s régénération, +70 PV max et explosions +50 %",
    apply: s => { s.drone += 2; s.regen += 3.2; s.maxHp += 70; s.hp += 70; s.corpseExp += 0.50; }
  },
  {
    id: 59, name: "Essaim Orion", req: [7, 11],
    desc: "+3 drones autonomes, +2 projectiles et explosions +55 %",
    apply: s => { s.drone += 3; s.multi += 2; s.corpseExp += 0.55; }
  },
  {
    id: 60, name: "Sanguinaire Foudre", req: [8, 9],
    desc: "+5 % vol de vie, +16 % crit, +0,45× dégâts crit, +20 % vitesse et -20 % recharge esquive",
    apply: s => { s.lifesteal += 0.05; s.crit = Math.min(0.90, s.crit + 0.16); s.critMult += 0.45; s.speed *= 1.20; s.dashCd *= 0.80; }
  },
  {
    id: 61, name: "Sanguinaire Éternel", req: [8, 10],
    desc: "+5 % vol de vie, +3,5 PV/s régénération, +75 PV max et +14 % crit",
    apply: s => { s.lifesteal += 0.05; s.regen += 3.5; s.maxHp += 75; s.hp += 75; s.crit = Math.min(0.90, s.crit + 0.14); }
  },
  {
    id: 62, name: "Sanguinaire Orion", req: [8, 11],
    desc: "+2 drones, +1 projectile, +5 % vol de vie et +16 % crit",
    apply: s => { s.drone += 2; s.multi += 1; s.lifesteal += 0.05; s.crit = Math.min(0.90, s.crit + 0.16); }
  },
  {
    id: 63, name: "Foudre Éternel", req: [9, 10],
    desc: "+18 % vitesse, -20 % recharge esquive, +3,2 PV/s régénération, +70 PV max et +65 px aimant",
    apply: s => { s.speed *= 1.18; s.dashCd *= 0.80; s.regen += 3.2; s.maxHp += 70; s.hp += 70; s.magnet += 65; }
  },
  {
    id: 64, name: "Foudre Orion", req: [9, 11],
    desc: "+2 drones, +1 projectile, +18 % vitesse, -18 % recharge esquive et +20 % vitesse tirs",
    apply: s => { s.drone += 2; s.multi += 1; s.speed *= 1.18; s.dashCd *= 0.82; s.projSpd *= 1.20; }
  },
  {
    id: 65, name: "Éternel Orion", req: [10, 11],
    desc: "+2 drones, +1 projectile, +3,5 PV/s régénération et +75 PV max",
    apply: s => { s.drone += 2; s.multi += 1; s.regen += 3.5; s.maxHp += 75; s.hp += 75; }
  }
];

const ENEMIES_INFO = [
  { id: 0, name: "Rôdeur", waveMin: 1, role: "Éclaireur équilibré qui fonce vers le joueur le plus proche." },
  { id: 1, name: "Sprinteur", waveMin: 2, role: "Très rapide et fragile, attaque en meute." },
  { id: 2, name: "Colosse", waveMin: 3, role: "Tank massif à haute résistance." },
  { id: 3, name: "Artilleur", waveMin: 4, role: "Garde ses distances et tire des projectiles rouges." },
  { id: 5, name: "Spectre", waveMin: 6, role: "Rapide et semi-transparent, contourne les défenses." },
  { id: 6, name: "Exploseur", waveMin: 8, role: "Accélère au contact et explose en zone." },
  { id: 7, name: "Gardien", waveMin: 11, role: "Blindé, résiste aux tirs légers." },
  { id: 8, name: "Nécromancien", waveMin: 14, role: "Tire des salves multiples à distance." },
  { id: 9, name: "Brute", waveMin: 18, role: "Charge violemment à grande vitesse." }
];

const BOSSES_INFO = [
  { id: 0, name: "Colosse de Braise", wave: "Vagues 5 – 45 (Aléatoire)", role: "Tir circulaire à 360°, onde thermique et charge enflammée." },
  { id: 1, name: "Faucheur Écarlate", wave: "Vagues 5 – 45 (Aléatoire)", role: "Charges enchaînées et salves en éventail." },
  { id: 2, name: "Léviathan Astral", wave: "Vagues 5 – 45 (Aléatoire)", role: "Vortex d'attraction, téléportation et barrage spiralé." },
  { id: 3, name: "Matriarche Virulente", wave: "Vagues 5 – 45 (Aléatoire)", role: "Invoque des nuées de sprinteurs et projette des salves en croix." },
  { id: 4, name: "Seigneur du Néant", wave: "Vagues 5 – 45 (Aléatoire)", role: "Combine téléportations centrales, anneaux et tirs précis." },
  { id: 5, name: "Archonte du Néant", wave: "Vagues 5 – 45 (Aléatoire)", role: "Téléportation tactique sur les flancs, croix rotative et puits gravitationnel." },
  { id: 6, name: "Colosse d'Airain", wave: "Vagues 5 – 45 (Aléatoire)", role: "Charge blindée rebondissant sur les remparts avec onde sismique à l'impact." },
  { id: 7, name: "Matriarche Spectrale", wave: "Vagues 5 – 45 (Aléatoire)", role: "Invoque des spectres et déploie des anneaux d'âmes en expansion." },
  { id: 8, name: "Inquisiteur Solaire", wave: "Vagues 5 – 45 (Aléatoire)", role: "Rayon solaire balayant, éclats radieux et salves convergentes." },
  { id: 9, name: "Malakor, l'Archinécromancien", wave: "Vague 50 (Boss Final)", role: "Maître du rituel ayant brisé le château : invocations, double spirale nécrotique et déchaînement final." }
];

const INITIAL_PATCH_NOTES = [
  {
    version: "v1.9 - Boss Légendaires, Flow Field & Solo Hors Ligne",
    date_label: "02 Dec. 2026",
    is_latest: true,
    items: [
      "5 nouveaux boss : Archonte du Néant, Colosse d'Airain, Matriarche Spectrale, Inquisiteur Solaire et Malakor, l'Archinécromancien en boss final de la vague 50.",
      "Nouvelle IA de déplacement (Flow Field + contournement anti-blocage) : les ennemis contournent proprement les piliers et remparts effondrés.",
      "Mode Solo Hors Ligne complet jouable sans connexion serveur, plus demandes d'amis avec notifications en direct et pseudos étendus à 24 caractères.",
      "Améliorations de combat & ergonomie : effet visuel de dégâts subis, buff de l'aimant d'XP, HUD du salon modernisé, anti-cheat et optimisation serveur via grille spatiale."
    ]
  },
  {
    version: "v1.8 - La Chute du Château & Grande Arène",
    date_label: "01 Dec. 2026",
    is_latest: false,
    items: [
      "Lore : intégration de l’histoire du château tombé aux mains des monstres invoqués (accueil, HUD en partie et nouvel onglet « Chroniques » dans l’encyclopédie).",
      "Carte étendue (1600 × 1120) : arène quatre fois plus grande avec caméra fluide centrée sur le joueur, mini-carte tactique en bas à droite et indicateurs hors-champ pour les boss et alliés à terre.",
      "Architecture & obstacles 2.5D : ajout de la rosace rituelle centrale, des bannières déchirées, de la herse brisée, ainsi que de 14 obstacles physiques (quatre piliers runiques, six remparts effondrés et quatre braseros) qui bloquent les déplacements et font rebondir les tirs Ricochet.",
      "Les Cinq Ailes du Château : chaque palier de 10 vagues affiche désormais l’aile correspondante (Cour d’Armes, Remparts Éventrés, Cryptes Englouties, Douves Alchimiques, Donjon Royal) et son récit.",
      "Équilibrage Ranked : temps de référence ajusté à 35 min (au lieu de 20 min) pour les parties longues, gain minimum garanti à +35 Elo par victoire et placement minimum à 1020 Elo (rang Argent) dès la première victoire."
    ]
  },
  {
    version: "v1.7 - Évolution & Ranked Elo",
    date_label: "28 Nov. 2026",
    is_latest: false,
    items: [
      "Base de données PostgreSQL persistante via Railway et reconnexion automatique aux parties en cours.",
      "Choix automatique des améliorations au bout de 15 secondes si aucun bonus n’est sélectionné.",
      "Chat en direct dans le salon et en partie, plus système d’amis complet (ajout, profil détaillé, rejoindre).",
      "Équilibrage majeur : nerf du combo Mitrailleuse lourde, buff massif des lames (taille, portée et dégâts) et buff de tous les bonus hors dégâts/cadence/vitesse/régén.",
      "La zone de gel déclenche désormais les coups critiques, le vol de vie et l’onde de choc.",
      "Ajout de 3 difficultés (Facile, Medium, Ranked), nouveau système Elo (0 = Non classé) et classement Ranked à partir de 1000 Elo.",
      "Musique d’ambiance et bruitages générés en Web Audio, menu Réglages (touches + volumes) et joystick tactile mobile."
    ]
  },
  {
    version: "v1.6 - HUD Latéral & Maîtrise",
    date_label: "24 Nov. 2026",
    is_latest: false,
    items: [
      "Interface 3 colonnes libérant intégralement l’arène de jeu.",
      "Tableau des statistiques en direct, relance des bonus et maîtrise des 10 classes."
    ]
  }
];

module.exports = {
  DT, VIEW_W, VIEW_H, WALL_PAD, MAP_OBSTACLES, W, H, MAX_PLAYERS, MAX_WAVE, PICK_TIMEOUT, RECONNECT_GRACE,
  DIFFICULTIES, RANKS, getRankFromElo, RARITIES, MAP_THEMES,
  CLASSES, UPGRADES, COMBOS, SUPER_COMBOS,
  ENEMIES_INFO, BOSSES_INFO, INITIAL_PATCH_NOTES
};