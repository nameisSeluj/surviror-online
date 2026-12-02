const {
  DT, W, H, WALL_PAD, MAX_WAVE, PICK_TIMEOUT, RECONNECT_GRACE,
  DIFFICULTIES, MAP_OBSTACLES, CLASSES, BOSSES_INFO
} = require("./constants");
const { offerUpgrades, applyUpgrade } = require("./upgrades");

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};

function distToSegment2(ax, ay, bx, by, px, py) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return wx * wx + wy * wy;
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) {
    const dx = px - bx;
    const dy = py - by;
    return dx * dx + dy * dy;
  }
  const t = c1 / c2;
  const projX = ax + t * vx;
  const projY = ay + t * vy;
  const dx = px - projX;
  const dy = py - projY;
  return dx * dx + dy * dy;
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
          // Centre exactement à l'intérieur du rectangle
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

// --- IA de contournement des murs et piliers ---
function isPointBlocked(px, py, rad) {
  if (px < WALL_PAD + rad || px > W - WALL_PAD - rad || py < WALL_PAD + rad || py > H - WALL_PAD - rad) {
    return true;
  }
  for (let i = 0; i < MAP_OBSTACLES.length; i++) {
    const obs = MAP_OBSTACLES[i];
    if (obs.shape === "circle") {
      const dx = px - obs.x;
      const dy = py - obs.y;
      const minD = rad + obs.r;
      if (dx * dx + dy * dy < minD * minD) return true;
    } else {
      const cx = Math.max(obs.x, Math.min(px, obs.x + obs.w));
      const cy = Math.max(obs.y, Math.min(py, obs.y + obs.h));
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy < rad * rad) return true;
    }
  }
  return false;
}

const STEER_OFFSETS = [0, 0.52, -0.52, 1.05, -1.05, 1.65, -1.65, 2.35, -2.35];

function steerDirection(e, targetX, targetY) {
  const baseAng = Math.atan2(targetY - e.y, targetX - e.x);
  const rad = (e.r || 11) + 4;
  const lookAhead = Math.max(26, rad + 18);

  const c0 = Math.cos(baseAng);
  const s0 = Math.sin(baseAng);
  if (!isPointBlocked(e.x + c0 * lookAhead * 0.55, e.y + s0 * lookAhead * 0.55, rad) &&
      !isPointBlocked(e.x + c0 * lookAhead, e.y + s0 * lookAhead, rad)) {
    e.steerSide = 0;
    return [c0, s0];
  }

  const pref = e.steerSide || (e.id % 2 === 0 ? 1 : -1);
  let bestAng = baseAng;
  let found = false;

  for (let i = 1; i < STEER_OFFSETS.length; i++) {
    const off = STEER_OFFSETS[i] * pref;
    const ang = baseAng + off;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    if (!isPointBlocked(e.x + ca * lookAhead * 0.6, e.y + sa * lookAhead * 0.6, rad) &&
        !isPointBlocked(e.x + ca * lookAhead, e.y + sa * lookAhead, rad)) {
      bestAng = ang;
      e.steerSide = off >= 0 ? 1 : -1;
      found = true;
      break;
    }
  }

  if (!found) {
    bestAng = baseAng + Math.PI * 0.5 * pref;
  }
  return [Math.cos(bestAng), Math.sin(bestAng)];
}

// --- Équilibrage vagues, boss et ennemis ---
const bossHpScale = w => (1 + (Math.max(1, w) - 1) * 0.09) * Math.pow(1.55, Math.floor((Math.max(1, w) - 1) / 5));
const bossDmgScale = w => (1 + (Math.max(1, w) - 1) * 0.06) * Math.pow(1.24, Math.floor((Math.max(1, w) - 1) / 5));
const mobHpScale = w => (1 + (Math.max(1, w) - 1) * 0.038) * Math.pow(1.34, Math.floor((Math.max(1, w) - 1) / 5));
const mobDmgScale = w => (1 + (Math.max(1, w) - 1) * 0.02) * Math.pow(1.12, Math.floor((Math.max(1, w) - 1) / 5));

function edgePos(m) {
  const a = Math.random() * 4;
  if (a < 1) return [rnd(40, W - 40), -m];
  if (a < 2) return [W + m, rnd(40, H - 40)];
  if (a < 3) return [rnd(40, W - 40), H + m];
  return [-m, rnd(40, H - 40)];
}

function shootEnemyBullet(r, x, y, vx, vy, dmg, l = 3.4) {
  r.X.push({ x, y, vx, vy, d: dmg, l });
}

function spawnBoss(r, forcedType) {
  const w = r.wave;
  const diff = DIFFICULTIES[r.diff] || DIFFICULTIES.medium;
  const pCount = r.pl.length;
  const nHp = (1 + (pCount - 1) * 0.55) * diff.hpMult;
  const nDmg = (1 + (pCount - 1) * 0.18) * diff.dmgMult;
  const scHp = bossHpScale(w);
  const scDmg = bossDmgScale(w);
  const bType = forcedType !== undefined ? forcedType : Math.floor((w / 5 - 1) % 9);
  const [x, y] = edgePos(32);

  const e = {
    id: ++r.eid, k: 4, bk: bType, r: 30, xp: 15 + Math.floor(w / 2),
    d: 26 * nDmg * scDmg, bd: 13 * nDmg * scDmg,
    sh: 2.0, sp2: 3.2, sp3: 5.5, dash: 0, chain: 0, windup: 0, spiral: 0,
    healCount: 0, vx: 0, vy: 0, slow: 0, slowVal: 0, steerSide: 0
  };

  if (bType === 0) {
    e.hp = (145 + w * 24) * nHp * scHp; e.sp = 38 * diff.spdMult; e.r = 32; e.d = 30 * nDmg * scDmg;
  } else if (bType === 1) {
    e.hp = (120 + w * 20) * nHp * scHp; e.sp = 64 * diff.spdMult; e.r = 26; e.d = 24 * nDmg * scDmg;
  } else if (bType === 2) {
    e.hp = (130 + w * 21) * nHp * scHp; e.sp = 34 * diff.spdMult; e.r = 28; e.bd = 7.5 * nDmg * scDmg;
  } else if (bType === 3) {
    e.hp = (160 + w * 25) * nHp * scHp; e.sp = 30 * diff.spdMult; e.r = 34;
  } else if (bType === 4) {
    e.hp = (175 + w * 26) * nHp * scHp; e.sp = 42 * diff.spdMult; e.r = 34; e.d = 31 * nDmg * scDmg; e.bd = 14 * nDmg * scDmg;
  } else if (bType === 5) {
    e.hp = (140 + w * 22) * nHp * scHp; e.sp = 46 * diff.spdMult; e.r = 29; e.bd = 11 * nDmg * scDmg;
  } else if (bType === 6) {
    e.hp = (185 + w * 28) * nHp * scHp; e.sp = 35 * diff.spdMult; e.r = 35; e.d = 34 * nDmg * scDmg; e.bd = 13 * nDmg * scDmg;
  } else if (bType === 7) {
    e.hp = (135 + w * 22) * nHp * scHp; e.sp = 48 * diff.spdMult; e.r = 28; e.bd = 10 * nDmg * scDmg;
  } else if (bType === 8) {
    e.hp = (150 + w * 24) * nHp * scHp; e.sp = 44 * diff.spdMult; e.r = 30; e.bd = 12 * nDmg * scDmg;
  } else {
    e.hp = (260 + w * 38) * nHp * scHp;
    e.sp = 45 * diff.spdMult;
    e.r = 38;
    e.xp = 120;
    e.d = 38 * nDmg * scDmg;
    e.bd = 16 * nDmg * scDmg;
  }

  e.x = x; e.y = y; e.mh = e.hp; e.bc = 0;
  r.E.push(e);
}

function spawnEnemy(r) {
  const w = r.wave;
  const diff = DIFFICULTIES[r.diff] || DIFFICULTIES.medium;
  const pCount = r.pl.length;
  const nHp = (1 + (pCount - 1) * 0.32) * diff.hpMult;
  const nDmg = (1 + (pCount - 1) * 0.09) * diff.dmgMult;
  const scHp = mobHpScale(w);
  const scDmg = mobDmgScale(w);
  const [x, y] = edgePos(28);

  const pool = [0, 0, 0];
  if (w >= 2) pool.push(1, 1);
  if (w >= 4) pool.push(3, 3);
  if (w >= 5) pool.push(2);
  if (w >= 6) pool.push(5, 5);
  if (w >= 8) pool.push(6, 6);
  if (w >= 11) pool.push(7, 7);
  if (w >= 14) pool.push(8, 8);
  if (w >= 18) pool.push(9);

  const k = pool[Math.floor(Math.random() * pool.length)];
  let e;
  if (k === 1) e = { k: 1, r: 8, hp: (1.3 + w * 0.20) * nHp * scHp, sp: 100, xp: 1, d: 6 * nDmg * scDmg };
  else if (k === 2) e = { k: 2, r: 17, hp: (7.5 + w * 1.05) * nHp * scHp, sp: 41, xp: 3, d: 13 * nDmg * scDmg };
  else if (k === 3) e = { k: 3, r: 10, hp: (2.3 + w * 0.36) * nHp * scHp, sp: 52, xp: 2, d: 6 * nDmg * scDmg, bd: 8 * nDmg * scDmg, sh: 2.2 };
  else if (k === 5) e = { k: 5, r: 10, hp: (2.5 + w * 0.38) * nHp * scHp, sp: 64, xp: 2, d: 8 * nDmg * scDmg, tp: 2.7 };
  else if (k === 6) e = { k: 6, r: 9, hp: (1.6 + w * 0.22) * nHp * scHp, sp: 110, xp: 2, d: 12 * nDmg * scDmg, bd: 8 * nDmg * scDmg };
  else if (k === 7) e = { k: 7, r: 13, hp: (4.6 + w * 0.68) * nHp * scHp, sp: 45, xp: 2, d: 13 * nDmg * scDmg, chg: 2.8, dash: 0, vx: 0, vy: 0 };
  else if (k === 8) e = { k: 8, r: 12, hp: (3.8 + w * 0.55) * nHp * scHp, sp: 43, xp: 2, d: 8 * nDmg * scDmg, bd: 8.5 * nDmg * scDmg, sh: 2.6 };
  else if (k === 9) e = { k: 9, r: 13, hp: (5.0 + w * 0.72) * nHp * scHp, sp: 38, xp: 3, d: 7 * nDmg * scDmg, sum: 3.8 };
  else e = { k: 0, r: 11, hp: (1.9 + w * 0.33) * nHp * scHp, sp: 62 + Math.min(w * 1.3, 28), xp: 1, d: 7 * nDmg * scDmg };

  e.sp *= diff.spdMult;
  e.id = ++r.eid; e.x = x; e.y = y; e.mh = e.hp; e.bc = 0; e.slow = 0; e.slowVal = 0; e.steerSide = 0;
  r.E.push(e);
}

function explodeKamikaze(r, e) {
  const diff = DIFFICULTIES[r.diff] || DIFFICULTIES.medium;
  r.ev.push([Math.round(e.x), Math.round(e.y), 6]);
  const bd = e.bd || 8 * mobDmgScale(r.wave) * diff.dmgMult;
  for (let i = 0; i < 6; i++) {
    const a = i * 1.0472;
    shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 195, Math.sin(a) * 195, bd, 2.4);
  }

  const blastRad = 68;
  const candidates = r.enemyHash ? r.enemyHash.query(e.x, e.y, blastRad) : r.E;
  for (let i = 0; i < candidates.length; i++) {
    const o = candidates[i];
    if (o === e || o.hp <= 0) continue;
    const dx = o.x - e.x;
    const dy = o.y - e.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > 0.001 && d2 < blastRad * blastRad) {
      const d = Math.sqrt(d2);
      const push = (blastRad - d) * 0.35;
      o.x += (dx / d) * push;
      o.y += (dy / d) * push;
    }
  }
}

function triggerCorpseExplosion(r, x, y, owner, victimMaxHp = 10) {
  const rad = 72;
  const r2 = rad * rad;
  const dmg = Math.max(owner.S.dmg * owner.S.corpseExp, victimMaxHp * owner.S.corpseExp * 0.35);
  r.ev.push([Math.round(x), Math.round(y), 7, rad]);

  const candidates = r.enemyHash ? r.enemyHash.query(x, y, rad + 24) : r.E;
  for (let i = 0; i < candidates.length; i++) {
    const e = candidates[i];
    if (e.hp > 0 && dist2(x, y, e.x, e.y) <= r2) {
      hitEnemy(r, e, dmg, owner.i, false, true);
    }
  }
}

function hitEnemy(r, e, dmg, ownerIdx, isCrit, fromExplosion = false) {
  const dealt = Math.min(Math.max(0, e.hp), dmg);
  e.hp -= dmg;
  if (isCrit) r.ev.push([Math.round(e.x), Math.round(e.y), 8, Math.round(dmg)]);

  const owner = r.pl[ownerIdx];
  if (!owner) return;

  owner.st.dmg += dealt;
  if (owner.S.lifesteal > 0 && owner.lsBank > 0 && dealt > 0) {
    const heal = Math.min(owner.lsBank, dealt * owner.S.lifesteal);
    owner.lsBank -= heal;
    owner.S.hp = Math.min(owner.S.maxHp, owner.S.hp + heal);
  }

  if (e.hp <= 0 && !e.dead) {
    e.dead = true;
    owner.st.kills++;
    if (!fromExplosion && owner.S.corpseExp > 0) {
      triggerCorpseExplosion(r, e.x, e.y, owner, e.mh);
    }
  }
}

function triggerNova(r, x, y, owner) {
  const rad = Math.round(88 + owner.S.nova * 22);
  const r2 = rad * rad;
  const dmg = owner.S.dmg * (1.5 + 0.65 * owner.S.nova);
  r.ev.push([Math.round(x), Math.round(y), 7, rad]);
  const candidates = r.enemyHash ? r.enemyHash.query(x, y, rad + 24) : r.E;
  for (let i = 0; i < candidates.length; i++) {
    const e = candidates[i];
    if (e.hp > 0 && dist2(x, y, e.x, e.y) <= r2) {
      const isCrit = owner.S.crit > 0 && Math.random() < owner.S.crit;
      hitEnemy(r, e, isCrit ? dmg * owner.S.critMult : dmg, owner.i, isCrit);
    }
  }
}

function updateEnemies(r, al, pRate, damagePlayer) {
  const pl = r.pl;
  const diff = DIFFICULTIES[r.diff] || DIFFICULTIES.medium;

  for (const e of r.E) {
    if (e.hp <= 0) continue;

    if (e.slow > 0) {
      e.slow -= DT;
      if (e.slow <= 0) e.slowVal = 0;
    }
    const slowFactor = e.slow > 0 ? (1 - e.slowVal) : 1;

    let t = null;
    let td2 = 1e12;
    for (const p of al) {
      if (p.down) continue;
      const d2 = dist2(e.x, e.y, p.x, p.y);
      if (d2 < td2) { td2 = d2; t = p; }
    }
    if (!t) break;
    const td = Math.sqrt(td2) || 1;
    const [dirX, dirY] = steerDirection(e, t.x, t.y);

    if (e.k === 4) {
      const enraged = e.hp < e.mh * 0.5;
      const rMult = pRate * (enraged ? 1.32 : 1);

      if (e.bk === 0) {
        if (e.dash > 0) {
          e.dash -= DT;
          e.x += e.vx * DT;
          e.y += e.vy * DT;
          if (Math.random() < 0.35) {
            const a = Math.random() * TAU;
            shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 130, Math.sin(a) * 130, e.bd, 2.6);
          }
        } else if (e.windup > 0) {
          e.windup -= DT;
          if (e.windup <= 0) {
            r.ev.push([Math.round(e.x), Math.round(e.y), 4]);
            const cnt = enraged ? 20 : 14;
            for (let i = 0; i < cnt; i++) {
              const a = i * (TAU / cnt) + r.t;
              shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 175, Math.sin(a) * 175, e.bd, 3.8);
            }
          }
        } else {
          e.x += dirX * e.sp * slowFactor * DT;
          e.y += dirY * e.sp * slowFactor * DT;
          e.sh -= DT * rMult;
          if (e.sh <= 0) {
            e.sh = 2.3;
            const ba = Math.atan2(t.y - e.y, t.x - e.x);
            for (let i = -2; i <= 2; i++) {
              shootEnemyBullet(r, e.x, e.y, Math.cos(ba + i * 0.2) * 210, Math.sin(ba + i * 0.2) * 210, e.bd, 3.4);
            }
          }
          e.sp2 -= DT * rMult;
          if (e.sp2 <= 0) { e.sp2 = 4.6; e.windup = 0.65; }
          if (enraged) {
            e.sp3 -= DT;
            if (e.sp3 <= 0) { e.sp3 = 4.5; e.dash = 0.42; e.vx = (t.x - e.x) / td * 340; e.vy = (t.y - e.y) / td * 340; }
          }
        }
      } else if (e.bk === 1) {
        if (e.dash > 0) {
          e.dash -= DT;
          e.x += e.vx * DT;
          e.y += e.vy * DT;
          if (e.dash <= 0) {
            const ba = Math.atan2(t.y - e.y, t.x - e.x);
            for (let i = -2; i <= 2; i++) {
              shootEnemyBullet(r, e.x, e.y, Math.cos(ba + i * 0.16) * 245, Math.sin(ba + i * 0.16) * 245, e.bd, 2.8);
            }
            if (e.chain > 0) { e.chain--; e.windup = 0.22; }
          }
        } else if (e.windup > 0) {
          e.windup -= DT;
          if (e.windup <= 0) { e.dash = 0.32; e.vx = (t.x - e.x) / td * 420; e.vy = (t.y - e.y) / td * 420; }
        } else {
          e.x += dirX * e.sp * slowFactor * DT;
          e.y += dirY * e.sp * slowFactor * DT;
          e.sp2 -= DT * rMult;
          if (e.sp2 <= 0) { e.sp2 = 3.6; e.chain = enraged ? 2 : 1; e.windup = 0.45; }
          e.sh -= DT * rMult;
          if (e.sh <= 0) {
            e.sh = 2.8;
            const cnt = enraged ? 12 : 8;
            for (let i = 0; i < cnt; i++) {
              const a = i * (TAU / cnt) + r.t * 1.4;
              shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 195, Math.sin(a) * 195, e.bd, 3.2);
            }
          }
        }
      } else if (e.bk === 2) {
        const v = td < 220 ? 0 : e.sp * slowFactor;
        e.x += dirX * v * DT;
        e.y += dirY * v * DT;
        for (const p of al) {
          const pd2 = dist2(e.x, e.y, p.x, p.y);
          if (pd2 > 45 * 45 && pd2 < 310 * 310) {
            const pd = Math.sqrt(pd2);
            const pull = (enraged ? 46 : 30) * DT;
            p.x += (e.x - p.x) / pd * pull;
            p.y += (e.y - p.y) / pd * pull;
          }
        }
        e.sp2 -= DT * rMult;
        if (e.sp2 <= 0) {
          e.sp2 = 4.4; e.x = rnd(140, W - 140); e.y = rnd(140, H - 140);
          r.ev.push([Math.round(e.x), Math.round(e.y), 2]);
          const cnt = enraged ? 10 : 8;
          for (let i = 0; i < cnt; i++) {
            const a = i * (TAU / cnt);
            shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 180, Math.sin(a) * 180, e.bd, 3.2);
          }
        }
        e.sh -= DT * rMult;
        if (e.sh <= 0) {
          e.sh = 1.9;
          const ba = Math.atan2(t.y - e.y, t.x - e.x);
          for (let i = -2; i <= 2; i++) shootEnemyBullet(r, e.x, e.y, Math.cos(ba + i * 0.22) * 205, Math.sin(ba + i * 0.22) * 205, e.bd, 3.1);
        }
        e.sp3 -= DT * rMult;
        if (e.sp3 <= 0) { e.sp3 = 5.2; e.spiral = 1.1; }
        if (e.spiral > 0) {
          e.spiral -= DT;
          if (Math.floor(e.spiral * 13) !== Math.floor((e.spiral + DT) * 13)) {
            const a = r.t * 6.0;
            shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 185, Math.sin(a) * 185, e.bd * 0.75, 3.0);
            shootEnemyBullet(r, e.x, e.y, Math.cos(a + 3.14) * 185, Math.sin(a + 3.14) * 185, e.bd * 0.75, 3.0);
          }
        }
      } else if (e.bk === 3) {
        e.x += dirX * e.sp * slowFactor * DT;
        e.y += dirY * e.sp * slowFactor * DT;
        e.sp2 -= DT * rMult;
        if (e.sp2 <= 0 && r.E.length < 55) {
          e.sp2 = 4.2;
          const scHp = bossHpScale(r.wave), scDmg = bossDmgScale(r.wave);
          const nHp = (1 + (pl.length - 1) * 0.55) * diff.hpMult;
          const nDmg = (1 + (pl.length - 1) * 0.18) * diff.dmgMult;
          for (let i = 0; i < 3; i++) {
            const sa = i * 2.09 + r.t;
            const sx = Math.max(40, Math.min(W - 40, e.x + Math.cos(sa) * 40));
            const sy = Math.max(40, Math.min(H - 40, e.y + Math.sin(sa) * 40));
            const m = { id: ++r.eid, k: 1, r: 8, hp: (1.8 + r.wave * 0.2) * nHp * scHp, sp: 104 * diff.spdMult, xp: 1, d: 8 * nDmg * scDmg, x: sx, y: sy, bc: 0, slow: 0, slowVal: 0, steerSide: 0 };
            m.mh = m.hp; r.E.push(m);
          }
          if (r.E.length > 6 && (e.healCount || 0) < 4) {
            e.hp = Math.min(e.mh, e.hp + e.mh * 0.005);
            e.healCount = (e.healCount || 0) + 1;
          }
        }
        e.sh -= DT * rMult;
        if (e.sh <= 0) {
          e.sh = 2.1;
          for (let arm = 0; arm < 4; arm++) {
            const base = arm * 1.5708 + r.t * 1.2;
            for (let s = -1; s <= 1; s++) shootEnemyBullet(r, e.x, e.y, Math.cos(base + s * 0.14) * 180, Math.sin(base + s * 0.14) * 180, e.bd, 3.5);
          }
        }
      } else if (e.bk === 4) {
        if (e.windup > 0) {
          e.windup -= DT;
          if (e.windup <= 0) {
            r.ev.push([Math.round(e.x), Math.round(e.y), 4]);
            const cnt = enraged ? 22 : 16;
            for (let i = 0; i < cnt; i++) {
              const a = i * (TAU / cnt) + r.t;
              shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 185, Math.sin(a) * 185, e.bd, 4.0);
            }
          }
        } else {
          e.x += dirX * e.sp * slowFactor * DT;
          e.y += dirY * e.sp * slowFactor * DT;
          e.sh -= DT * rMult;
          if (e.sh <= 0) {
            e.sh = 2.0;
            const cnt = enraged ? 14 : 10;
            for (let i = 0; i < cnt; i++) {
              const a = i * (TAU / cnt) + r.t * 1.8;
              shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 175, Math.sin(a) * 175, e.bd, 4.0);
            }
            const ba = Math.atan2(t.y - e.y, t.x - e.x);
            for (let j = -1; j <= 1; j++) shootEnemyBullet(r, e.x, e.y, Math.cos(ba + j * 0.18) * 240, Math.sin(ba + j * 0.18) * 240, e.bd, 3.4);
          }
          e.sp3 -= DT * rMult;
          if (e.sp3 <= 0) {
            e.sp3 = 6.2; e.x = W / 2 + rnd(-120, 120); e.y = H / 2 + rnd(-90, 90);
            r.ev.push([Math.round(e.x), Math.round(e.y), 2]); e.windup = 0.7;
          }
        }
      } else if (e.bk === 5) {
        e.x += dirX * e.sp * slowFactor * DT;
        e.y += dirY * e.sp * slowFactor * DT;
        for (const p of al) {
          const pd2 = dist2(e.x, e.y, p.x, p.y);
          if (pd2 > 55 * 55 && pd2 < 270 * 270) {
            const pd = Math.sqrt(pd2);
            const pull = (enraged ? 38 : 24) * DT;
            p.x += (e.x - p.x) / pd * pull;
            p.y += (e.y - p.y) / pd * pull;
          }
        }
        e.sh -= DT * rMult;
        if (e.sh <= 0) {
          e.sh = 1.65;
          const arms = enraged ? 6 : 4;
          for (let i = 0; i < arms; i++) {
            const a = i * (TAU / arms) + r.t * 2.1;
            shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 210, Math.sin(a) * 210, e.bd, 3.4);
          }
        }
        e.sp2 -= DT * rMult;
        if (e.sp2 <= 0) {
          e.sp2 = 4.1;
          const flankA = Math.atan2(t.y - e.y, t.x - e.x) + (Math.random() < 0.5 ? 1.35 : -1.35);
          e.x = Math.max(110, Math.min(W - 110, t.x + Math.cos(flankA) * 190));
          e.y = Math.max(110, Math.min(H - 110, t.y + Math.sin(flankA) * 190));
          r.ev.push([Math.round(e.x), Math.round(e.y), 5]);
          const cnt = enraged ? 12 : 8;
          for (let i = 0; i < cnt; i++) {
            const a = i * (TAU / cnt);
            shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 170, Math.sin(a) * 170, e.bd, 3.1);
          }
        }
      } else if (e.bk === 6) {
        if (e.dash > 0) {
          e.dash -= DT;
          e.x += e.vx * DT;
          e.y += e.vy * DT;
          if (e.dash <= 0) {
            r.ev.push([Math.round(e.x), Math.round(e.y), 4]);
            const cnt = enraged ? 18 : 12;
            for (let i = 0; i < cnt; i++) {
              const a = i * (TAU / cnt);
              shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 205, Math.sin(a) * 205, e.bd, 3.0);
            }
          }
        } else if (e.windup > 0) {
          e.windup -= DT;
          if (e.windup <= 0) {
            e.dash = 0.55;
            e.vx = (t.x - e.x) / td * 390;
            e.vy = (t.y - e.y) / td * 390;
          }
        } else {
          e.x += dirX * e.sp * slowFactor * DT;
          e.y += dirY * e.sp * slowFactor * DT;
          e.sp2 -= DT * rMult;
          if (e.sp2 <= 0) { e.sp2 = 4.2; e.windup = 0.65; }
          e.sh -= DT * rMult;
          if (e.sh <= 0) {
            e.sh = 2.4;
            const ba = Math.atan2(t.y - e.y, t.x - e.x);
            for (let i = -3; i <= 3; i++) {
              shootEnemyBullet(r, e.x, e.y, Math.cos(ba + i * 0.15) * 195, Math.sin(ba + i * 0.15) * 195, e.bd, 3.2);
            }
          }
        }
      } else if (e.bk === 7) {
        const v = td < 200 ? 0 : e.sp * slowFactor;
        e.x += dirX * v * DT;
        e.y += dirY * v * DT;
        e.sh -= DT * rMult;
        if (e.sh <= 0) {
          e.sh = 2.5;
          const cnt = enraged ? 18 : 14;
          const gap = Math.atan2(t.y - e.y, t.x - e.x) + (Math.random() - 0.5) * 0.9;
          for (let i = 0; i < cnt; i++) {
            const a = i * (TAU / cnt);
            if (Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap))) < 0.34) continue;
            shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 165, Math.sin(a) * 165, e.bd, 4.2);
          }
        }
        e.sp2 -= DT * rMult;
        if (e.sp2 <= 0 && r.E.length < 52) {
          e.sp2 = 4.8;
          const scHp = bossHpScale(r.wave), scDmg = bossDmgScale(r.wave);
          const nHp = (1 + (pl.length - 1) * 0.55) * diff.hpMult;
          const nDmg = (1 + (pl.length - 1) * 0.18) * diff.dmgMult;
          for (let i = 0; i < 2; i++) {
            const a = r.t + i * Math.PI;
            const m = {
              id: ++r.eid, k: 5, r: 10, hp: (2.2 + r.wave * 0.25) * nHp * scHp, sp: 74 * diff.spdMult,
              xp: 1, d: 8 * nDmg * scDmg, tp: 2.4, x: e.x + Math.cos(a) * 32, y: e.y + Math.sin(a) * 32,
              bc: 0, slow: 0, slowVal: 0, steerSide: 0
            };
            m.mh = m.hp; r.E.push(m);
          }
        }
      } else if (e.bk === 8) {
        e.x += dirX * e.sp * slowFactor * DT;
        e.y += dirY * e.sp * slowFactor * DT;
        e.sh -= DT * rMult;
        if (e.sh <= 0) {
          e.sh = 1.55;
          const ba = Math.atan2(t.y - e.y, t.x - e.x) + Math.sin(r.t * 2.4) * 0.45;
          for (let i = -1; i <= 1; i++) {
            shootEnemyBullet(r, e.x, e.y, Math.cos(ba + i * 0.08) * 265, Math.sin(ba + i * 0.08) * 265, e.bd, 3.2);
          }
        }
        e.sp2 -= DT * rMult;
        if (e.sp2 <= 0) {
          e.sp2 = 4.0;
          const cnt = enraged ? 16 : 12;
          for (let i = 0; i < cnt; i++) {
            const a = i * (TAU / cnt) + r.t;
            shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 150, Math.sin(a) * 150, e.bd * 0.9, 4.0);
          }
        }
      } else {
        // Malakor, l'Archinécromancien (Boss Final Vague 50)
        const phase3 = e.hp < e.mh * 0.30;
        const phase2 = e.hp < e.mh * 0.65;
        const fMult = rMult * (phase3 ? 1.35 : (phase2 ? 1.15 : 1));

        if (e.windup > 0) {
          e.windup -= DT;
          if (e.windup <= 0) {
            r.ev.push([Math.round(e.x), Math.round(e.y), 4]);
            const cnt = phase3 ? 28 : 20;
            for (let i = 0; i < cnt; i++) {
              const a = i * (TAU / cnt) + r.t;
              shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 195, Math.sin(a) * 195, e.bd, 4.2);
            }
          }
        } else {
          e.x += dirX * e.sp * slowFactor * DT;
          e.y += dirY * e.sp * slowFactor * DT;

          e.sh -= DT * fMult;
          if (e.sh <= 0) {
            e.sh = 0.24;
            const arms = phase3 ? 4 : (phase2 ? 3 : 2);
            for (let i = 0; i < arms; i++) {
              const a = r.t * 3.4 + i * (TAU / arms);
              shootEnemyBullet(r, e.x, e.y, Math.cos(a) * 190, Math.sin(a) * 190, e.bd * 0.85, 3.8);
            }
          }

          e.sp2 -= DT * fMult;
          if (e.sp2 <= 0) {
            e.sp2 = 4.6;
            const ba = Math.atan2(t.y - e.y, t.x - e.x);
            for (let j = -2; j <= 2; j++) {
              shootEnemyBullet(r, e.x, e.y, Math.cos(ba + j * 0.16) * 245, Math.sin(ba + j * 0.16) * 245, e.bd, 3.5);
            }
            if (r.E.length < 48) {
              const scHp = bossHpScale(r.wave), scDmg = bossDmgScale(r.wave);
              const nHp = (1 + (pl.length - 1) * 0.55) * diff.hpMult;
              const nDmg = (1 + (pl.length - 1) * 0.18) * diff.dmgMult;
              for (let s = 0; s < 2; s++) {
                const sa = ba + (s === 0 ? 1.2 : -1.2);
                const m = {
                  id: ++r.eid, k: 8, r: 12, hp: (3.5 + r.wave * 0.35) * nHp * scHp, sp: 46 * diff.spdMult,
                  xp: 2, d: 9 * nDmg * scDmg, bd: 10 * nDmg * scDmg, sh: 2.0,
                  x: Math.max(60, Math.min(W - 60, e.x + Math.cos(sa) * 48)),
                  y: Math.max(60, Math.min(H - 60, e.y + Math.sin(sa) * 48)),
                  bc: 0, slow: 0, slowVal: 0, steerSide: 0
                };
                m.mh = m.hp; r.E.push(m);
              }
            }
          }

          if (phase2) {
            e.sp3 -= DT * fMult;
            if (e.sp3 <= 0) {
              e.sp3 = phase3 ? 5.2 : 6.8;
              e.x = W / 2 + rnd(-90, 90);
              e.y = H / 2 + rnd(-70, 70);
              r.ev.push([Math.round(e.x), Math.round(e.y), 2]);
              e.windup = 0.65;
            }
          }
        }
      }
    } else if (e.k === 5) {
      e.x += dirX * e.sp * slowFactor * DT;
      e.y += dirY * e.sp * slowFactor * DT;
      e.tp -= DT;
      if (e.tp <= 0) {
        e.tp = 2.7;
        const step = Math.min(110, Math.max(40, td - 28));
        e.x = Math.max(36, Math.min(W - 36, e.x + dirX * step));
        e.y = Math.max(36, Math.min(H - 36, e.y + dirY * step));
        r.ev.push([Math.round(e.x), Math.round(e.y), 5]);
      }
    } else if (e.k === 7) {
      if (e.dash > 0) {
        e.dash -= DT;
        e.x += e.vx * DT;
        e.y += e.vy * DT;
      } else {
        e.chg -= DT;
        const v = e.chg < 0.45 ? 0 : e.sp * slowFactor;
        e.x += dirX * v * DT;
        e.y += dirY * v * DT;
        if (e.chg <= 0) {
          e.chg = 3.0;
          e.dash = 0.40;
          e.vx = dirX * 320 * diff.spdMult;
          e.vy = dirY * 320 * diff.spdMult;
        }
      }
    } else if (e.k === 8) {
      const v = td < 250 ? 0 : e.sp * slowFactor;
      e.x += dirX * v * DT;
      e.y += dirY * v * DT;
      e.sh -= DT;
      if (e.sh <= 0) {
        e.sh = 2.6;
        const ba = Math.atan2(t.y - e.y, t.x - e.x);
        const bd = e.bd || 8.5 * mobDmgScale(r.wave) * diff.dmgMult;
        for (let i = -1; i <= 1; i++) shootEnemyBullet(r, e.x, e.y, Math.cos(ba + i * 0.22) * 185, Math.sin(ba + i * 0.22) * 185, bd, 3.2);
      }
    } else if (e.k === 9) {
      const v = td < 260 ? 0 : e.sp * slowFactor;
      e.x += dirX * v * DT;
      e.y += dirY * v * DT;
      e.sum -= DT;
      if (e.sum <= 0 && r.E.length < 45) {
        e.sum = 3.8;
        const scHp = mobHpScale(r.wave), scDmg = mobDmgScale(r.wave);
        const nHp = (1 + (pl.length - 1) * 0.32) * diff.hpMult;
        const nDmg = (1 + (pl.length - 1) * 0.09) * diff.dmgMult;
        for (let i = 0; i < 2; i++) {
          const a = Math.random() * TAU;
          const m = {
            id: ++r.eid, k: 1, r: 8, hp: (1.2 + r.wave * 0.18) * nHp * scHp, sp: 98 * diff.spdMult, xp: 1, d: 6 * nDmg * scDmg,
            x: Math.max(36, Math.min(W - 36, e.x + Math.cos(a) * 26)),
            y: Math.max(36, Math.min(H - 36, e.y + Math.sin(a) * 26)),
            bc: 0, slow: 0, slowVal: 0, steerSide: 0
          };
          m.mh = m.hp; r.E.push(m);
        }
        r.ev.push([Math.round(e.x), Math.round(e.y), 9]);
      }
    } else {
      const v = e.k === 3 && td < 220 ? 0 : e.sp * slowFactor;
      e.x += dirX * v * DT;
      e.y += dirY * v * DT;
      if (e.k === 3) {
        e.sh = (e.sh === undefined ? 2.2 : e.sh) - DT;
        if (e.sh <= 0) {
          e.sh = 2.4;
          const bd = e.bd || 8 * mobDmgScale(r.wave) * diff.dmgMult;
          shootEnemyBullet(r, e.x, e.y, (t.x - e.x) / td * 175, (t.y - e.y) / td * 175, bd, 3.2);
        }
      }
    }

    // Répulsion fluide entre ennemis
    if (r.enemyHash) {
      const rad = e.r || 11;
      const neighbors = r.enemyHash.query(e.x, e.y, rad * 2.4);
      for (let j = 0; j < neighbors.length; j++) {
        const o = neighbors[j];
        if (o === e || o.hp <= 0) continue;
        const dx = e.x - o.x;
        const dy = e.y - o.y;
        const minDist = rad + (o.r || 11);
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.001 && d2 < minDist * minDist) {
          const d = Math.sqrt(d2);
          const push = (minDist - d) * 0.35;
          e.x += (dx / d) * push;
          e.y += (dy / d) * push;
        }
      }
    }

    // Collisions avec les obstacles du château (hors entrée initiale hors-écran)
    const insideArena = e.x > WALL_PAD && e.x < W - WALL_PAD && e.y > WALL_PAD && e.y < H - WALL_PAD;
    resolveCircleArena(e, e.r || 11, insideArena);

    if (td < e.r + t.r && t.invT <= 0) {
      damagePlayer(t, e.d);
      if (e.k === 6) { e.hp = 0; e.dead = true; }
    }
  }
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
  const rjKey = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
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

  // --- IA et déplacement des ennemis ---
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