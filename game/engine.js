const {
  DT, W, H, WALL_PAD, MAX_WAVE, PICK_TIMEOUT, RECONNECT_GRACE,
  DIFFICULTIES, MAP_OBSTACLES, CLASSES, BOSSES_INFO
} = require("./constants");
const { offerUpgrades, applyUpgrade } = require("./upgrades");
const {
  dist2,
  distToSegment2,
  spawnBoss,
  spawnEnemy,
  explodeKamikaze,
  hitEnemy,
  triggerNova,
  updateEnemies
} = require("./entities");

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

function generateSecureRejoinKey() {
  try {
    const nodeCrypto = require("crypto");
    if (nodeCrypto && typeof nodeCrypto.randomBytes === "function") {
      return nodeCrypto.randomBytes(16).toString("hex");
    }
  } catch (e) {}
  if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    const arr = new Uint8Array(16);
    globalThis.crypto.getRandomValues(arr);
    return Array.from(arr, b => b.toString(16).padStart(2, "0")).join("");
  }
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

// --- Grille spatiale (Spatial Hashing) ---
class SpatialHash {
  constructor(cellSize = 96) {
    this.cs = cellSize;
    this.cells = new Map();
  }
  clear() {
    this.cells.clear();
  }
  insert(obj) {
    const cx = Math.floor(obj.x / this.cs);
    const cy = Math.floor(obj.y / this.cs);
    const key = (cx << 16) ^ cy;
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    bucket.push(obj);
  }
  query(x, y, rad) {
    const minX = Math.floor((x - rad) / this.cs);
    const maxX = Math.floor((x + rad) / this.cs);
    const minY = Math.floor((y - rad) / this.cs);
    const maxY = Math.floor((y + rad) / this.cs);
    const out = [];
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const bucket = this.cells.get((cx << 16) ^ cy);
        if (bucket) {
          for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
        }
      }
    }
    return out;
  }
}

// --- Collisions murs, piliers et braseros ---
function resolveCircleArena(ent, rad, clampEdges = true) {
  if (clampEdges) {
    if (ent.x < WALL_PAD + rad) ent.x = WALL_PAD + rad;
    else if (ent.x > W - WALL_PAD - rad) ent.x = W - WALL_PAD - rad;
    if (ent.y < WALL_PAD + rad) ent.y = WALL_PAD + rad;
    else if (ent.y > H - WALL_PAD - rad) ent.y = H - WALL_PAD - rad;
  }

  for (let i = 0; i < MAP_OBSTACLES.length; i++) {
    const obs = MAP_OBSTACLES[i];
    if (obs.shape === "circle") {
      const dx = ent.x - obs.x;
      const dy = ent.y - obs.y;
      const minD = rad + obs.r;
      const d2 = dx * dx + dy * dy;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2) || 0.001;
        const push = minD - d;
        ent.x += (dx / d) * push;
        ent.y += (dy / d) * push;
      }
    } else {
      const cx = Math.max(obs.x, Math.min(ent.x, obs.x + obs.w));
      const cy = Math.max(obs.y, Math.min(ent.y, obs.y + obs.h));
      const dx = ent.x - cx;
      const dy = ent.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < rad * rad) {
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = rad - d;
          ent.x += (dx / d) * push;
          ent.y += (dy / d) * push;
        } else {
          const left = Math.abs(ent.x - obs.x);
          const right = Math.abs(obs.x + obs.w - ent.x);
          const top = Math.abs(ent.y - obs.y);
          const bottom = Math.abs(obs.y + obs.h - ent.y);
          const m = Math.min(left, right, top, bottom);
          if (m === left) ent.x = obs.x - rad;
          else if (m === right) ent.x = obs.x + obs.w + rad;
          else if (m === top) ent.y = obs.y - rad;
          else ent.y = obs.y + obs.h + rad;
        }
      }
    }
  }
}

function hitObstacleSegment(x, y, rad = 3) {
  for (let i = 0; i < MAP_OBSTACLES.length; i++) {
    const obs = MAP_OBSTACLES[i];
    if (obs.shape === "circle") {
      const dx = x - obs.x;
      const dy = y - obs.y;
      const minD = rad + obs.r;
      if (dx * dx + dy * dy <= minD * minD) {
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        return { nx: dx / d, ny: dy / d };
      }
    } else {
      const cx = Math.max(obs.x, Math.min(x, obs.x + obs.w));
      const cy = Math.max(obs.y, Math.min(y, obs.y + obs.h));
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= rad * rad) {
        if (Math.abs(dx) > Math.abs(dy)) return { nx: dx >= 0 ? 1 : -1, ny: 0 };
        return { nx: 0, ny: dy >= 0 ? 1 : -1 };
      }
    }
  }
  return null;
}

// --- Gestion des joueurs & salles ---
function makeBaseStats(skin) {
  const s = {
    hp: 100,
    maxHp: 100,
    dmg: 1.0,
    rate: 2.0,
    multi: 1,
    pierce: 0,
    bounce: 0,
    speed: 175,
    lifesteal: 0,
    orb: 0,
    orbRad: 62,
    orbSize: 1.0,
    orbSpd: 1.0,
    orbDmgMult: 1.0,
    armor: 0,
    crit: 0.05,
    critMult: 2.2,
    nova: 0,
    novaEvery: 5,
    projSpd: 440,
    frostR: 0,
    frostSlow: 0,
    frostDmg: 0,
    regen: 0,
    corpseExp: 0,
    drone: 0,
    magnet: 85,
    xpMult: 1.0,
    dashCd: 1.0,
    revivePower: 1.0
  };
  const cl = CLASSES[skin] || CLASSES[0];
  if (cl && typeof cl.apply === "function") cl.apply(s);
  return s;
}

function isSkinTaken(room, skin, excludePlayer) {
  if (!room || !Array.isArray(room.pl)) return false;
  return room.pl.some(p => p !== excludePlayer && p.skin === skin);
}

function findFreeSkin(room, preferredSkin) {
  const pref = Math.max(0, Math.min(CLASSES.length - 1, parseInt(preferredSkin, 10) || 0));
  if (!isSkinTaken(room, pref, null)) return pref;
  for (let i = 0; i < CLASSES.length; i++) {
    if (!isSkinTaken(room, i, null)) return i;
  }
  return pref;
}

function createPlayer(ws, idx, info = {}) {
  const skin = Math.max(0, Math.min(CLASSES.length - 1, parseInt(info.skin, 10) || 0));
  const rjKey = generateSecureRejoinKey();
  return {
    ws,
    i: idx,
    userId: info.userId || null,
    name: String(info.name || ("Survivant " + (idx + 1))).slice(0, 24),
    skin,
    rank: info.rank || 0,
    elo: info.elo || 0,
    eloDelta: 0,
    rejoinKey: rjKey,
    disconnected: false,
    disconnectTime: 0,

    x: W / 2,
    y: H / 2,
    r: 11,
    dx: 0,
    dy: 0,
    down: false,
    rev: 0,
    revBy: 0,
    invT: 0,
    dsh: 0,
    dc: 0,
    scd: 0,
    shots: 0,
    sc: 0,
    droneCd: 0,
    frostTick: 0,
    lsBank: 0,

    pend: 0,
    ch: null,
    pickTimer: 0,
    rerolls: 2,
    inv: {},
    combos: {},
    superCombos: {},
    st: { kills: 0, dmg: 0, taken: 0, revives: 0, gems: 0 },
    S: makeBaseStats(skin)
  };
}

function resetRoom(room) {
  room.E = [];
  room.B = [];
  room.G = [];
  room.X = [];
  room.ev = [];
  room.links = [];
  room.fullLink = 0;
  room.t = 0;
  room.eid = 0;
  room.frostT = 0;
  room.orbAngle = 0;
  room.kills = 0;
  room.xp = 0;
  room.lvl = 1;
  room.need = 10;
  room.wave = 0;
  room.toSpawn = 0;
  room.spawnCd = 0;
  room.waveDelay = 0.6;
  room.paused = false;
  room.pausedBy = -1;
  room.recorded = false;
  room.enemyHash = new SpatialHash(96);
  room._flow = null;

  const cnt = Math.max(1, room.pl.length);
  room.pl.forEach((p, idx) => {
    p.i = idx;
    const ang = (idx / cnt) * TAU;
    const rad = cnt === 1 ? 0 : 54;
    p.x = W / 2 + Math.cos(ang) * rad;
    p.y = H / 2 + Math.sin(ang) * rad;
    p.dx = 0;
    p.dy = 0;
    p.down = false;
    p.rev = 0;
    p.revBy = 0;
    p.invT = 1.5;
    p.dsh = 0;
    p.dc = 0;
    p.scd = 0.2;
    p.shots = 0;
    p.sc = 0;
    p.droneCd = 0.5;
    p.frostTick = 0;
    p.lsBank = 0;
    p.pend = 0;
    p.ch = null;
    p.pickTimer = 0;
    p.rerolls = 2;
    p.inv = {};
    p.combos = {};
    p.superCombos = {};
    p.eloDelta = 0;
    p.st = { kills: 0, dmg: 0, taken: 0, revives: 0, gems: 0 };
    p.S = makeBaseStats(p.skin);
  });
}

function startNextWave(room) {
  room.wave += 1;
  const pCount = Math.max(1, room.pl.length);
  const pMult = 1 + (pCount - 1) * 0.42;

  if (room.wave === MAX_WAVE) {
    spawnBoss(room, 9);
    room.toSpawn = Math.round((10 + room.wave * 0.6) * pMult);
  } else if (room.wave % 5 === 0) {
    spawnBoss(room);
    room.toSpawn = Math.round((6 + room.wave * 0.8) * pMult);
  } else {
    room.toSpawn = Math.round((5 + room.wave * 1.85) * pMult);
  }
  room.spawnCd = 0.25;
}

function grantSquadXp(room, amount) {
  const diff = DIFFICULTIES[room.diff] || DIFFICULTIES.medium;
  let avgMult = 0;
  for (const p of room.pl) avgMult += (p.S.xpMult || 1);
  avgMult /= Math.max(1, room.pl.length);

  room.xp += amount * diff.xpMult * avgMult;

  while (room.xp >= room.need) {
    room.xp -= room.need;
    room.lvl += 1;
    room.need = Math.round(10 + room.lvl * 5.2 + Math.pow(room.lvl, 1.38) * 1.6);

    for (const p of room.pl) {
      if (p.disconnected) continue;
      p.pend += 1;
      if (!p.ch) offerUpgrades(p, room.lvl);
    }
  }
}

function findNearestEnemy(room, x, y, maxDist = Infinity) {
  let best = null;
  let bestD2 = maxDist * maxDist;
  for (let i = 0; i < room.E.length; i++) {
    const e = room.E[i];
    if (e.hp <= 0) continue;
    const d2 = dist2(x, y, e.x, e.y);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = e;
    }
  }
  return best;
}

function tickRoom(room, onWin) {
  if (room.st !== "play") return;

  // Expiration de grâce pour joueurs déconnectés
  const nowMs = Date.now();
  for (let i = room.pl.length - 1; i >= 0; i--) {
    const p = room.pl[i];
    if (p.disconnected && nowMs - p.disconnectTime >= RECONNECT_GRACE * 1000) {
      room.pl.splice(i, 1);
    }
  }
  if (room.pl.length === 0) {
    room.st = "over";
    return;
  }
  room.pl.forEach((p, idx) => { p.i = idx; });

  // Gestion du compte à rebours de sélection automatique des améliorations
  let anyPicking = false;
  for (const p of room.pl) {
    if (p.ch && p.ch.length > 0) {
      anyPicking = true;
      p.pickTimer -= DT;
      if (p.pickTimer <= 0) {
        const autoChoice = p.ch[0];
        applyUpgrade(room, p, autoChoice);
        p.invT = Math.max(p.invT, 0.6);
        p.pend = Math.max(0, p.pend - 1);
        if (p.pend > 0) offerUpgrades(p, room.lvl);
        else {
          p.ch = null;
          p.pickTimer = 0;
        }
      }
    }
  }

  if (room.paused || anyPicking) return;

  room.t += DT;
  room.orbAngle = (room.orbAngle || 0) + 3.1 * DT;
  if (!room.enemyHash) room.enemyHash = new SpatialHash(96);

  // --- Liens d'escouade (proximité entre alliés vivants) ---
  const alive = room.pl.filter(p => !p.down && !p.disconnected);
  const links = [];
  const LINK_DIST2 = 165 * 165;
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      if (dist2(alive[i].x, alive[i].y, alive[j].x, alive[j].y) <= LINK_DIST2) {
        links.push([alive[i].i, alive[j].i]);
      }
    }
  }
  room.links = links;
  const maxPairs = alive.length >= 2 ? (alive.length * (alive.length - 1)) / 2 : 0;
  room.fullLink = alive.length >= 2 && links.length === maxPairs ? 1 : 0;
  const squadDmgBonus = room.fullLink ? 1.18 : 1.0;

  // Fonction centrale des dégâts subis par un joueur
  const damagePlayer = (p, rawDmg) => {
    if (p.down || p.invT > 0) return;
    const reduced = Math.max(1, rawDmg * (1 - Math.min(0.80, p.S.armor || 0)));
    p.S.hp = Math.max(0, p.S.hp - reduced);
    p.st.taken += reduced;
    p.invT = 0.55;
    room.ev.push([Math.round(p.x), Math.round(p.y), 11, p.i]);

    if (p.S.hp <= 0) {
      p.down = true;
      p.rev = 0;
      p.revBy = 0;
      p.dsh = 0;
    }
  };

  // --- Déplacements, régénération, réanimation, aura de givre, lames, tir & drones ---
  for (const p of room.pl) {
    if (p.invT > 0) p.invT = Math.max(0, p.invT - DT);
    if (p.dc > 0) p.dc = Math.max(0, p.dc - DT);
    if (p.dsh > 0) p.dsh = Math.max(0, p.dsh - DT);

    // Banque max de vol de vie par seconde (anti-invulnérabilité)
    p.lsBank = Math.min(p.S.maxHp * 0.16, (p.lsBank || 0) + p.S.maxHp * 0.08 * DT);

    if (p.down) {
      p.revBy = 0;
      continue;
    }

    // Régénération passive
    if (p.S.regen > 0 && p.S.hp < p.S.maxHp) {
      p.S.hp = Math.min(p.S.maxHp, p.S.hp + p.S.regen * DT);
    }

    // Mouvement joueur
    if (!p.disconnected) {
      const mag = Math.hypot(p.dx, p.dy);
      if (mag > 0.01) {
        const nx = p.dx / Math.max(1, mag);
        const ny = p.dy / Math.max(1, mag);
        const spd = p.S.speed * (p.dsh > 0 ? 2.85 : 1.0);
        p.x += nx * spd * DT;
        p.y += ny * spd * DT;
      }
    }
    resolveCircleArena(p, p.r, true);
  }

  // Réanimation des alliés à terre
  for (const downP of room.pl) {
    if (!downP.down) continue;
    let helpers = 0;
    let power = 0;
    for (const helper of alive) {
      if (dist2(downP.x, downP.y, helper.x, helper.y) <= 62 * 62) {
        helpers++;
        power += helper.S.revivePower || 1;
      }
    }
    downP.revBy = helpers;
    if (helpers > 0) {
      downP.rev += power * DT;
      if (downP.rev >= 2.2) {
        downP.down = false;
        downP.rev = 0;
        downP.revBy = 0;
        downP.S.hp = Math.round(downP.S.maxHp * 0.55);
        downP.invT = 2.0;
        for (const helper of alive) {
          if (dist2(downP.x, downP.y, helper.x, helper.y) <= 62 * 62) {
            helper.st.revives += 1;
          }
        }
      }
    } else {
      downP.rev = Math.max(0, downP.rev - 0.35 * DT);
    }
  }

  // Vérification défaite totale
  if (room.pl.every(p => p.down || p.disconnected)) {
    room.st = "over";
    return;
  }

  // --- Gestion des vagues et apparitions ---
  if (room.toSpawn > 0) {
    room.spawnCd -= DT;
    if (room.spawnCd <= 0) {
      spawnEnemy(room);
      room.toSpawn -= 1;
      room.spawnCd = Math.max(0.14, 0.72 - room.wave * 0.011);
    }
  } else if (room.E.length === 0) {
    if (room.wave >= MAX_WAVE) {
      room.st = "win";
      if (typeof onWin === "function") onWin(room);
      return;
    }
    room.waveDelay -= DT;
    if (room.waveDelay <= 0) {
      startNextWave(room);
      room.waveDelay = 1.6;
    }
  }

  // Reconstruit le SpatialHash des ennemis vivants
  room.enemyHash.clear();
  for (let i = 0; i < room.E.length; i++) {
    if (room.E[i].hp > 0) room.enemyHash.insert(room.E[i]);
  }

  // --- Armes automatiques, aura de givre, lames orbitales et drones ---
  for (const p of alive) {
    // 1. Aura de givre (Cryomancien / upgrade 12)
    if (p.S.frostR > 0) {
      p.frostTick = (p.frostTick || 0) - DT;
      const doFrostDmg = p.frostTick <= 0;
      if (doFrostDmg) p.frostTick = 0.5;

      const near = room.enemyHash.query(p.x, p.y, p.S.frostR + 36);
      for (let i = 0; i < near.length; i++) {
        const e = near[i];
        if (e.hp <= 0) continue;
        const maxD = p.S.frostR + (e.r || 11);
        if (dist2(p.x, p.y, e.x, e.y) <= maxD * maxD) {
          e.slow = 0.6;
          e.slowVal = Math.max(e.slowVal || 0, p.S.frostSlow || 0.35);
          if (doFrostDmg && p.S.frostDmg > 0) {
            const isCrit = p.S.crit > 0 && Math.random() < p.S.crit;
            const dmg = p.S.frostDmg * 0.5 * squadDmgBonus * (isCrit ? p.S.critMult : 1);
            hitEnemy(room, e, dmg, p.i, isCrit);
          }
        }
      }
    }

    // 2. Lames orbitales
    if (p.S.orb > 0) {
      const orbCount = p.S.orb;
      const orbRad = p.S.orbRad || 62;
      const bladeHitR = 13 * (p.S.orbSize || 1);
      const bladeDmg = 14 * p.S.dmg * (p.S.orbDmgMult || 1) * squadDmgBonus * DT * 6.5;

      for (let q = 0; q < orbCount; q++) {
        const oa = room.orbAngle * (p.S.orbSpd || 1) + (q * TAU) / orbCount;
        const bx = p.x + Math.cos(oa) * orbRad;
        const by = p.y + Math.sin(oa) * orbRad;
        const near = room.enemyHash.query(bx, by, bladeHitR + 36);
        for (let i = 0; i < near.length; i++) {
          const e = near[i];
          if (e.hp <= 0) continue;
          const hitD = bladeHitR + (e.r || 11);
          if (dist2(bx, by, e.x, e.y) <= hitD * hitD) {
            const isCrit = Math.random() < (p.S.crit * 0.35);
            hitEnemy(room, e, isCrit ? bladeDmg * p.S.critMult : bladeDmg, p.i, isCrit);
          }
        }
      }
    }

    // 3. Tir automatique principal
    p.scd -= DT;
    if (p.scd <= 0 && room.E.length > 0) {
      const target = findNearestEnemy(room, p.x, p.y, 760);
      if (target) {
        p.scd = 1 / Math.max(0.25, p.S.rate);
        p.sc = (p.sc + 1) % 1000;
        p.shots += 1;

        const baseAng = Math.atan2(target.y - p.y, target.x - p.x);
        const count = Math.max(1, p.S.multi);
        const spread = count === 1 ? 0 : Math.min(0.65, 0.11 * (count - 1));

        for (let s = 0; s < count; s++) {
          const frac = count === 1 ? 0 : (s / (count - 1)) - 0.5;
          const ang = baseAng + frac * spread;
          const isCrit = p.S.crit > 0 && Math.random() < p.S.crit;
          const baseDmg = 10 * p.S.dmg * squadDmgBonus;
          room.B.push({
            x: p.x + Math.cos(ang) * 14,
            y: p.y + Math.sin(ang) * 14,
            vx: Math.cos(ang) * p.S.projSpd,
            vy: Math.sin(ang) * p.S.projSpd,
            dmg: isCrit ? baseDmg * p.S.critMult : baseDmg,
            crit: isCrit,
            owner: p.i,
            pierce: p.S.pierce || 0,
            bounce: p.S.bounce || 0,
            big: count >= 4 || p.S.dmg >= 2.2,
            life: 1.65,
            hitIds: new Set()
          });
        }

        room.ev.push([Math.round(p.x), Math.round(p.y), 10, p.i]);

        if (p.S.nova > 0 && p.shots % (p.S.novaEvery || 5) === 0) {
          triggerNova(room, p.x, p.y, p);
        }
      }
    }

    // 4. Drones autonomes
    if (p.S.drone > 0) {
      p.droneCd -= DT;
      if (p.droneCd <= 0 && room.E.length > 0) {
        const target = findNearestEnemy(room, p.x, p.y, 680);
        if (target) {
          p.droneCd = Math.max(0.22, 0.95 / (1 + (p.S.drone - 1) * 0.45));
          const ang = Math.atan2(target.y - (p.y - 20), target.x - p.x);
          const isCrit = p.S.crit > 0 && Math.random() < p.S.crit;
          const dmg = 8.5 * p.S.dmg * squadDmgBonus * (isCrit ? p.S.critMult : 1);
          room.B.push({
            x: p.x,
            y: p.y - 20,
            vx: Math.cos(ang) * (p.S.projSpd * 1.15),
            vy: Math.sin(ang) * (p.S.projSpd * 1.15),
            dmg,
            crit: isCrit,
            owner: p.i,
            pierce: 0,
            bounce: 0,
            big: false,
            life: 1.45,
            hitIds: new Set()
          });
        }
      }
    }
  }

  // --- Mise à jour des projectiles alliés ---
  for (let i = room.B.length - 1; i >= 0; i--) {
    const b = room.B[i];
    b.life -= DT;
    if (b.life <= 0) {
      room.B.splice(i, 1);
      continue;
    }

    const ox = b.x;
    const oy = b.y;
    b.x += b.vx * DT;
    b.y += b.vy * DT;

    // Rebonds sur les bords de l'arène
    let bounced = false;
    if (b.x < WALL_PAD) {
      if (b.bounce > 0) { b.x = WALL_PAD; b.vx = Math.abs(b.vx); b.bounce--; bounced = true; }
      else { room.B.splice(i, 1); continue; }
    } else if (b.x > W - WALL_PAD) {
      if (b.bounce > 0) { b.x = W - WALL_PAD; b.vx = -Math.abs(b.vx); b.bounce--; bounced = true; }
      else { room.B.splice(i, 1); continue; }
    }
    if (b.y < WALL_PAD) {
      if (b.bounce > 0) { b.y = WALL_PAD; b.vy = Math.abs(b.vy); b.bounce--; bounced = true; }
      else { room.B.splice(i, 1); continue; }
    } else if (b.y > H - WALL_PAD) {
      if (b.bounce > 0) { b.y = H - WALL_PAD; b.vy = -Math.abs(b.vy); b.bounce--; bounced = true; }
      else { room.B.splice(i, 1); continue; }
    }

    // Rebonds ou blocage sur les obstacles physiques du château
    const hitObs = hitObstacleSegment(b.x, b.y, b.big ? 4 : 3);
    if (hitObs) {
      if (b.bounce > 0) {
        const dot = b.vx * hitObs.nx + b.vy * hitObs.ny;
        b.vx -= 2 * dot * hitObs.nx;
        b.vy -= 2 * dot * hitObs.ny;
        b.x = ox + b.vx * DT * 0.5;
        b.y = oy + b.vy * DT * 0.5;
        b.bounce--;
        bounced = true;
      } else {
        room.B.splice(i, 1);
        continue;
      }
    }
    if (bounced) b.hitIds.clear();

    // Détection d'impact sur les ennemis proches du segment
    const midX = (ox + b.x) * 0.5;
    const midY = (oy + b.y) * 0.5;
    const segR = Math.hypot(b.x - ox, b.y - oy) * 0.5 + 42;
    const candidates = room.enemyHash.query(midX, midY, segR);

    let destroyed = false;
    for (let j = 0; j < candidates.length; j++) {
      const e = candidates[j];
      if (e.hp <= 0 || b.hitIds.has(e.id)) continue;
      const hitR = (e.r || 11) + (b.big ? 5 : 3);
      if (distToSegment2(ox, oy, b.x, b.y, e.x, e.y) <= hitR * hitR) {
        b.hitIds.add(e.id);
        hitEnemy(room, e, b.dmg, b.owner, b.crit);

        if (b.bounce > 0) {
          b.bounce--;
          const nxt = findNearestEnemy(room, e.x, e.y, 260);
          if (nxt && nxt !== e) {
            const spd = Math.hypot(b.vx, b.vy);
            const ang = Math.atan2(nxt.y - e.y, nxt.x - e.x);
            b.vx = Math.cos(ang) * spd;
            b.vy = Math.sin(ang) * spd;
          }
        } else if (b.pierce > 0) {
          b.pierce--;
        } else {
          destroyed = true;
          break;
        }
      }
    }

    if (destroyed) {
      room.B.splice(i, 1);
    }
  }

  // --- IA et déplacement des ennemis (via entities.js / Flow Field) ---
  const pRate = 1 + (Math.max(1, room.pl.length) - 1) * 0.14;
  updateEnemies(room, alive, pRate, damagePlayer);

  // --- Nettoyage des ennemis éliminés & drop des gemmes XP ---
  for (let i = room.E.length - 1; i >= 0; i--) {
    const e = room.E[i];
    if (e.hp <= 0) {
      room.kills += 1;
      if (e.k === 6) {
        explodeKamikaze(room, e);
      } else {
        room.ev.push([Math.round(e.x), Math.round(e.y), e.k === 4 ? 4 : e.k]);
      }

      const gemCount = e.k === 4 ? 8 : 1;
      const xpPerGem = Math.max(1, Math.round((e.xp || 1) / gemCount));
      for (let g = 0; g < gemCount; g++) {
        if (room.G.length >= 260) {
          grantSquadXp(room, xpPerGem);
        } else {
          const a = Math.random() * TAU;
          const off = gemCount > 1 ? rnd(4, 24) : 0;
          room.G.push({
            x: Math.max(WALL_PAD + 8, Math.min(W - WALL_PAD - 8, e.x + Math.cos(a) * off)),
            y: Math.max(WALL_PAD + 8, Math.min(H - WALL_PAD - 8, e.y + Math.sin(a) * off)),
            xp: xpPerGem,
            l: 45
          });
        }
      }
      room.E.splice(i, 1);
    }
  }

  // --- Mise à jour des projectiles ennemis ---
  for (let i = room.X.length - 1; i >= 0; i--) {
    const xb = room.X[i];
    xb.l -= DT;
    if (xb.l <= 0) {
      room.X.splice(i, 1);
      continue;
    }
    const ox = xb.x;
    const oy = xb.y;
    xb.x += xb.vx * DT;
    xb.y += xb.vy * DT;

    if (xb.x < WALL_PAD || xb.x > W - WALL_PAD || xb.y < WALL_PAD || xb.y > H - WALL_PAD || hitObstacleSegment(xb.x, xb.y, 4)) {
      room.X.splice(i, 1);
      continue;
    }

    let hitP = false;
    for (const p of alive) {
      const hitR = p.r + 5;
      if (distToSegment2(ox, oy, xb.x, xb.y, p.x, p.y) <= hitR * hitR) {
        damagePlayer(p, xb.d);
        hitP = true;
        break;
      }
    }
    if (hitP) room.X.splice(i, 1);
  }

  // --- Aimantation et collecte des gemmes d'XP ---
  for (let i = room.G.length - 1; i >= 0; i--) {
    const g = room.G[i];
    g.l -= DT;
    if (g.l <= 0) {
      room.G.splice(i, 1);
      continue;
    }

    let collector = null;
    let bestD2 = Infinity;
    for (const p of alive) {
      const d2 = dist2(g.x, g.y, p.x, p.y);
      const magR = p.S.magnet || 85;
      if (d2 <= magR * magR && d2 < bestD2) {
        bestD2 = d2;
        collector = p;
      }
    }

    if (collector) {
      const d = Math.sqrt(bestD2) || 1;
      const pullSpd = 340;
      g.x += ((collector.x - g.x) / d) * pullSpd * DT;
      g.y += ((collector.y - g.y) / d) * pullSpd * DT;

      if (d <= collector.r + 12) {
        collector.st.gems += 1;
        grantSquadXp(room, g.xp || 1);
        room.ev.push([Math.round(g.x), Math.round(g.y), 12, collector.i]);
        room.G.splice(i, 1);
      }
    }
  }
}

// --- Construction et envoi des snapshots réseau ---
function buildSnapshot(room, leaderboard) {
  const boss = room.E.find(e => e.k === 4 && e.hp > 0);
  let bossName = "";
  if (boss) {
    const info = BOSSES_INFO.find(b => b.id === boss.bk);
    bossName = info ? info.name : "Boss";
  }

  const th = Math.min(4, Math.floor((Math.max(1, room.wave) - 1) / 10));
  const rem = Math.max(0, (room.toSpawn || 0) + room.E.length);
  const anyPicking = room.pl.some(p => p.ch && p.ch.length > 0);
  const pz = Boolean(room.paused || anyPicking);

  const names = room.pl.map(p => p.name);
  const skins = room.pl.map(p => p.skin);
  const ranks = room.pl.map(p => p.rank || 0);

  const pArr = room.pl.map(p => [
    Math.round(p.x),
    Math.round(p.y),
    Math.max(0, Math.round(p.S.hp * 10) / 10),
    Math.round(p.S.maxHp),
    p.down ? 1 : 0,
    Math.round((p.rev || 0) * 100) / 100,
    p.invT > 0 ? 1 : 0,
    p.pend || 0,
    Math.round(p.S.magnet || 85),
    Math.max(0, Math.round((p.dc || 0) * 10) / 10),
    p.S.orb || 0,
    0,
    0,
    p.sc || 0,
    Math.round((p.S.orbSpd || 1) * 100) / 100,
    0,
    p.skin || 0,
    p.revBy || 0,
    Math.round(p.S.frostR || 0),
    p.st.kills || 0,
    0,
    p.S.drone || 0,
    Math.round(p.S.orbRad || 62),
    Math.round((p.S.orbSize || 1) * 100) / 100,
    p.disconnected ? 1 : 0
  ]);

  const eArr = room.E.map(e => [
    Math.round(e.x),
    Math.round(e.y),
    e.k,
    Math.max(1, Math.ceil((e.hp / Math.max(1, e.mh)) * 100)),
    e.bk || 0,
    (e.windup > 0 || e.dash > 0 || (e.k === 7 && e.chg < 0.45)) ? 1 : 0,
    e.slow > 0 ? 1 : 0,
    e.id
  ]);

  const bArr = room.B.map(b => [
    Math.round(b.x),
    Math.round(b.y),
    Math.round(b.vx),
    Math.round(b.vy),
    b.owner,
    b.big ? 1 : 0
  ]);

  const gArr = room.G.map(g => [Math.round(g.x), Math.round(g.y)]);
  const xArr = room.X.map(x => [Math.round(x.x), Math.round(x.y), Math.round(x.vx), Math.round(x.vy)]);

  const stats = room.pl.map(p => ({
    i: p.i,
    name: p.name,
    skin: p.skin,
    kills: p.st.kills,
    dmg: Math.round(p.st.dmg),
    taken: Math.round(p.st.taken),
    rev: p.st.revives,
    gems: p.st.gems,
    rank: p.rank || 0,
    elo: p.elo || 0,
    eloDelta: p.eloDelta || 0,
    cmb: Object.entries(p.combos).map(([id, lvl]) => ({ id: Number(id), lvl })),
    sup: Object.keys(p.superCombos).map(id => ({ id: Number(id) }))
  }));

  for (const me of room.pl) {
    if (!me.ws || me.ws.readyState !== 1 || me.disconnected) continue;

    const stMe = {
      dmg: Math.round(me.S.dmg * 100) / 100,
      rate: Math.round(me.S.rate * 10) / 10,
      multi: me.S.multi,
      pierce: me.S.pierce,
      bounce: me.S.bounce,
      crit: Math.round(me.S.crit * 100),
      critMult: Math.round(me.S.critMult * 10) / 10,
      projSpd: Math.round((me.S.projSpd / 440) * 100),
      nova: me.S.nova,
      novaEvery: me.S.novaEvery,
      corpseExp: Math.round(me.S.corpseExp * 100),
      drone: me.S.drone,
      hp: Math.ceil(me.S.hp),
      maxHp: Math.round(me.S.maxHp),
      armor: Math.round(me.S.armor * 100),
      regen: Math.round(me.S.regen * 10) / 10,
      lifesteal: Math.round(me.S.lifesteal * 1000) / 10,
      speed: Math.round((me.S.speed / 175) * 100),
      orb: me.S.orb,
      orbSpd: Math.round(me.S.orbSpd * 100),
      frostSlow: Math.round(me.S.frostSlow * 100),
      magnet: Math.round(me.S.magnet),
      xpMult: Math.round(me.S.xpMult * 100)
    };

    const snap = {
      t: "state",
      code: room.code,
      st: room.st,
      diff: room.diff,
      me: me.i,
      rjKey: me.rejoinKey,
      mapW: W,
      mapH: H,
      wv: room.wave,
      mw: MAX_WAVE,
      th,
      rem,
      l: room.lvl,
      xp: Math.floor(room.xp),
      nd: room.need,
      tm: Math.round(room.t * 10) / 10,
      k: room.kills,
      n: room.pl.length,
      names,
      skins,
      ranks,
      myRank: me.rank || 0,
      myElo: me.elo || 0,
      pz,
      mpz: Boolean(room.paused),
      pby: room.pausedBy,
      oa: Math.round((room.orbAngle || 0) * 100) / 100,
      lks: room.links,
      flk: room.fullLink ? 1 : 0,
      bn: bossName,
      bh: boss ? Math.max(1, Math.ceil((boss.hp / Math.max(1, boss.mh)) * 100)) : 0,
      ch: me.ch,
      pt: Math.ceil(me.pickTimer || 0),
      rr: me.rerolls || 0,
      inv: me.inv,
      cmb: Object.entries(me.combos).map(([id, lvl]) => ({ id: Number(id), lvl })),
      sup: Object.keys(me.superCombos).map(id => ({ id: Number(id) })),
      stMe,
      stats,
      p: pArr,
      E: eArr,
      B: bArr,
      G: gArr,
      X: xArr,
      ev: room.ev
    };

    if (leaderboard) snap.lb = leaderboard;

    try {
      me.ws.send(JSON.stringify(snap));
    } catch (e) {}
  }

  room.ev = [];
}

module.exports = {
  isSkinTaken,
  findFreeSkin,
  createPlayer,
  resetRoom,
  tickRoom,
  buildSnapshot
};