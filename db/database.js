const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
  MAX_WAVE, DIFFICULTIES, RANKS, getRankFromElo, RARITIES, MAP_THEMES,
  CLASSES, UPGRADES, COMBOS, SUPER_COMBOS, ENEMIES_INFO, BOSSES_INFO, INITIAL_PATCH_NOTES
} = require("../game/constants");

const SECRET = process.env.AUTH_SECRET || "ink-survivors-local-secret-key";
const DATA_DIR = path.join(__dirname, "..", "data");
const JSON_PATH = path.join(DATA_DIR, "db.json");

let pool = null;
let mem = null;

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  const { hash } = hashPassword(password, salt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(expectedHash, "hex"));
}

function signToken(user) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, username: user.username })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  if (sig !== expected) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function buildWavesCatalog() {
  const waves = [];
  for (let w = 1; w <= MAX_WAVE; w++) {
    const enemies = ["Rôdeur"];
    if (w >= 2) enemies.push("Sprinteur");
    if (w >= 4) enemies.push("Artilleur");
    if (w >= 5) enemies.push("Colosse");
    if (w >= 6) enemies.push("Spectre");
    if (w >= 8) enemies.push("Exploseur");
    if (w >= 11) enemies.push("Gardien");
    if (w >= 14) enemies.push("Nécromancien");
    if (w >= 18) enemies.push("Brute");

    let boss = null;
    if (w === 50) boss = "Les 5 Boss réunis";
    else if (w >= 45) boss = `${Math.min(4, 2 + Math.floor((w - 45) / 2))} Boss aléatoires`;
    else if (w % 5 === 0) boss = BOSSES_INFO[Math.floor((w / 5 - 1) % 5)].name;

    const baseCount = w % 5 === 0 ? (6 + Math.round(w * 0.8)) : Math.round(5 + w * 1.85);
    const hpMult = Number(((1 + (w - 1) * 0.038) * Math.pow(1.34, Math.floor((w - 1) / 5))).toFixed(2));
    waves.push({ wave: w, boss, baseCount, hpMult, enemies });
  }
  return waves;
}

function buildEncyclopediaPayload() {
  return {
    difficulties: DIFFICULTIES,
    themes: MAP_THEMES,
    ranks: RANKS,
    rarities: RARITIES,
    classes: CLASSES.map(c => ({ id: c.id, name: c.name, passive: c.passive, bonus: c.bonus })),
    upgrades: UPGRADES.map(u => ({ id: u.id, short: u.short, desc: u.desc(1) })),
    combos: COMBOS.map(c => ({
      id: c.id,
      name: c.name,
      desc: c.desc,
      req: c.req.map(idx => UPGRADES[idx].short)
    })),
    super_combos: SUPER_COMBOS.map(sc => ({
      id: sc.id,
      name: sc.name,
      desc: sc.desc,
      req: sc.req.map(idx => COMBOS[idx].name)
    })),
    enemies: ENEMIES_INFO,
    bosses: BOSSES_INFO,
    waves: buildWavesCatalog()
  };
}

function saveLocalJson() {
  if (!mem) return;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(JSON_PATH, JSON.stringify(mem, null, 2), "utf8");
}

async function initDb() {
  const encyclopedia = buildEncyclopediaPayload();

  if (process.env.DATABASE_URL) {
    const { Pool } = require("pg");
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: false }
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(24) UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        elo INTEGER NOT NULL DEFAULT 0,
        rank_id INTEGER NOT NULL DEFAULT 0,
        preferred_skin INTEGER NOT NULL DEFAULT 0,
        total_kills INTEGER NOT NULL DEFAULT 0,
        total_games INTEGER NOT NULL DEFAULT 0,
        total_wins INTEGER NOT NULL DEFAULT 0,
        best_wave INTEGER NOT NULL DEFAULT 0,
        best_time REAL,
        total_dmg BIGINT NOT NULL DEFAULT 0,
        total_revives INTEGER NOT NULL DEFAULT 0,
        total_gems INTEGER NOT NULL DEFAULT 0,
        mastery_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE users ADD COLUMN IF NOT EXISTS elo INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS best_time REAL;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS total_dmg BIGINT NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS total_revives INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS total_gems INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS mastery_json JSONB NOT NULL DEFAULT '{}'::jsonb;

      CREATE TABLE IF NOT EXISTS friends (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        friend_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, friend_id)
      );

      CREATE TABLE IF NOT EXISTS leaderboard (
        id SERIAL PRIMARY KEY,
        squad_size INTEGER NOT NULL,
        diff VARCHAR(16) NOT NULL DEFAULT 'medium',
        time_sec REAL NOT NULL,
        players_json JSONB NOT NULL,
        date_label VARCHAR(32) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE leaderboard ADD COLUMN IF NOT EXISTS diff VARCHAR(16) NOT NULL DEFAULT 'medium';

      CREATE TABLE IF NOT EXISTS patch_notes (
        id SERIAL PRIMARY KEY,
        version VARCHAR(80) UNIQUE NOT NULL,
        date_label VARCHAR(32) NOT NULL,
        is_latest INTEGER NOT NULL DEFAULT 0,
        items_json JSONB NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS encyclopedia (
        category VARCHAR(32) PRIMARY KEY,
        data_json JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    for (let i = 0; i < INITIAL_PATCH_NOTES.length; i++) {
      const pn = INITIAL_PATCH_NOTES[i];
      await pool.query(
        `INSERT INTO patch_notes (version, date_label, is_latest, items_json, sort_order)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (version) DO UPDATE SET
           date_label = EXCLUDED.date_label,
           is_latest = EXCLUDED.is_latest,
           items_json = EXCLUDED.items_json,
           sort_order = EXCLUDED.sort_order`,
        [pn.version, pn.date_label, pn.is_latest ? 1 : 0, JSON.stringify(pn.items), i]
      );
    }

    for (const [category, data] of Object.entries(encyclopedia)) {
      await pool.query(
        `INSERT INTO encyclopedia (category, data_json, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (category) DO UPDATE SET data_json = EXCLUDED.data_json, updated_at = NOW()`,
        [category, JSON.stringify(data)]
      );
    }
    return;
  }

  if (fs.existsSync(JSON_PATH)) {
    mem = JSON.parse(fs.readFileSync(JSON_PATH, "utf8"));
  } else {
    mem = {
      nextUserId: 1,
      users: [],
      friends: [],
      leaderboard: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] },
      patch_notes: INITIAL_PATCH_NOTES,
      encyclopedia
    };
  }
  mem.friends = mem.friends || [];
  mem.patch_notes = INITIAL_PATCH_NOTES;
  mem.encyclopedia = encyclopedia;
  saveLocalJson();
}

function sanitizeUser(u) {
  const elo = Number(u.elo) || 0;
  return {
    id: u.id,
    username: u.username,
    elo,
    rank: getRankFromElo(elo),
    skin: u.preferred_skin ?? u.skin ?? 0,
    kills: Number(u.total_kills ?? u.kills ?? 0),
    games: Number(u.total_games ?? u.games ?? 0),
    wins: Number(u.total_wins ?? u.wins ?? 0),
    bestWave: Number(u.best_wave ?? u.bestWave ?? 0),
    bestTime: u.best_time !== undefined && u.best_time !== null ? Number(u.best_time) : null,
    totalDmg: Number(u.total_dmg ?? u.totalDmg ?? 0),
    totalRevives: Number(u.total_revives ?? u.totalRevives ?? 0),
    totalGems: Number(u.total_gems ?? u.totalGems ?? 0),
    mastery: u.mastery_json || u.mastery || {}
  };
}

async function registerUser(rawUsername, password, rawSkin = 0) {
  const username = String(rawUsername || "").trim().replace(/\s+/g, " ").slice(0, 18);
  if (username.length < 3) throw new Error("Le pseudo doit contenir au moins 3 caractères.");
  if (!password || String(password).length < 4) throw new Error("Le mot de passe doit contenir au moins 4 caractères.");

  const skin = Math.max(0, Math.min(CLASSES.length - 1, parseInt(rawSkin, 10) || 0));
  const { salt, hash } = hashPassword(password);

  if (pool) {
    const existing = await pool.query("SELECT id FROM users WHERE LOWER(username) = LOWER($1)", [username]);
    if (existing.rows.length > 0) throw new Error("Ce pseudo est déjà utilisé.");
    const res = await pool.query(
      `INSERT INTO users (username, password_hash, salt, elo, rank_id, preferred_skin)
       VALUES ($1, $2, $3, 0, 0, $4) RETURNING *`,
      [username, hash, salt, skin]
    );
    const user = sanitizeUser(res.rows[0]);
    return { user, token: signToken(user) };
  }

  if (mem.users.some(u => u.username.toLowerCase() === username.toLowerCase())) {
    throw new Error("Ce pseudo est déjà utilisé.");
  }
  const newUser = {
    id: mem.nextUserId++,
    username,
    password_hash: hash,
    salt,
    elo: 0,
    rank_id: 0,
    preferred_skin: skin,
    total_kills: 0,
    total_games: 0,
    total_wins: 0,
    best_wave: 0,
    best_time: null,
    total_dmg: 0,
    total_revives: 0,
    total_gems: 0,
    mastery_json: {}
  };
  mem.users.push(newUser);
  saveLocalJson();
  const user = sanitizeUser(newUser);
  return { user, token: signToken(user) };
}

async function loginUser(rawUsername, password) {
  const username = String(rawUsername || "").trim();
  if (!username || !password) throw new Error("Identifiants incomplets.");

  if (pool) {
    const res = await pool.query("SELECT * FROM users WHERE LOWER(username) = LOWER($1)", [username]);
    const row = res.rows[0];
    if (!row || !verifyPassword(password, row.salt, row.password_hash)) {
      throw new Error("Pseudo ou mot de passe incorrect.");
    }
    const user = sanitizeUser(row);
    return { user, token: signToken(user) };
  }

  const row = mem.users.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (!row || !verifyPassword(password, row.salt, row.password_hash)) {
    throw new Error("Pseudo ou mot de passe incorrect.");
  }
  const user = sanitizeUser(row);
  return { user, token: signToken(user) };
}

async function getUserById(id) {
  if (!id) return null;
  if (pool) {
    const res = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
    return res.rows[0] ? sanitizeUser(res.rows[0]) : null;
  }
  const row = mem.users.find(u => u.id === id);
  return row ? sanitizeUser(row) : null;
}

async function updateUserSkin(userId, skinIdx) {
  const skin = Math.max(0, Math.min(CLASSES.length - 1, parseInt(skinIdx, 10) || 0));
  if (pool) {
    await pool.query("UPDATE users SET preferred_skin = $1 WHERE id = $2", [skin, userId]);
    return;
  }
  const row = mem.users.find(u => u.id === userId);
  if (row) {
    row.preferred_skin = skin;
    saveLocalJson();
  }
}

async function recordMatchStats(userId, {
  kills = 0, dmg = 0, revives = 0, gems = 0, wave = 0, timeSec = null,
  won = false, newElo = null, skin = 0
}) {
  if (!userId) return;
  const user = await getUserById(userId);
  if (!user) return;

  const mast = Object.assign({}, user.mastery || {});
  const key = String(skin || 0);
  const cm = Object.assign({ games: 0, wins: 0, kills: 0, dmg: 0, bestWave: 0 }, mast[key]);
  cm.games += 1;
  if (won) cm.wins += 1;
  cm.kills += Math.round(kills);
  cm.dmg += Math.round(dmg);
  cm.bestWave = Math.max(cm.bestWave, wave);
  mast[key] = cm;

  const finalElo = newElo !== null ? Math.max(0, Math.round(newElo)) : user.elo;
  const finalRank = getRankFromElo(finalElo);
  const winTime = (won && timeSec !== null) ? Number(timeSec) : null;

  if (pool) {
    await pool.query(
      `UPDATE users SET
        total_kills = total_kills + $1,
        total_games = total_games + 1,
        total_wins = total_wins + $2,
        best_wave = GREATEST(best_wave, $3),
        best_time = CASE
          WHEN $4::real IS NULL THEN best_time
          WHEN best_time IS NULL THEN $4::real
          ELSE LEAST(best_time, $4::real)
        END,
        total_dmg = total_dmg + $5,
        total_revives = total_revives + $6,
        total_gems = total_gems + $7,
        elo = $8,
        rank_id = $9,
        mastery_json = $10
       WHERE id = $11`,
      [
        Math.round(kills), won ? 1 : 0, wave, winTime,
        Math.round(dmg), Math.round(revives), Math.round(gems),
        finalElo, finalRank, JSON.stringify(mast), userId
      ]
    );
    return;
  }

  const row = mem.users.find(u => u.id === userId);
  if (row) {
    row.total_kills += Math.round(kills);
    row.total_games += 1;
    if (won) row.total_wins += 1;
    row.best_wave = Math.max(row.best_wave, wave);
    if (winTime !== null && (row.best_time === null || winTime < row.best_time)) {
      row.best_time = winTime;
    }
    row.total_dmg = (row.total_dmg || 0) + Math.round(dmg);
    row.total_revives = (row.total_revives || 0) + Math.round(revives);
    row.total_gems = (row.total_gems || 0) + Math.round(gems);
    row.elo = finalElo;
    row.rank_id = finalRank;
    row.mastery_json = mast;
    saveLocalJson();
  }
}

async function addFriend(userId, targetUsername) {
  const name = String(targetUsername || "").trim();
  if (!name) throw new Error("Entre le pseudo du joueur à ajouter.");

  let target = null;
  if (pool) {
    const res = await pool.query("SELECT * FROM users WHERE LOWER(username) = LOWER($1)", [name]);
    target = res.rows[0] ? sanitizeUser(res.rows[0]) : null;
  } else {
    const row = mem.users.find(u => u.username.toLowerCase() === name.toLowerCase());
    target = row ? sanitizeUser(row) : null;
  }

  if (!target) throw new Error("Joueur introuvable.");
  if (target.id === userId) throw new Error("Tu ne peux pas t’ajouter toi-même.");

  if (pool) {
    await pool.query(
      "INSERT INTO friends (user_id, friend_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [userId, target.id]
    );
    return target;
  }
  if (!mem.friends.some(f => f.userId === userId && f.friendId === target.id)) {
    mem.friends.push({ userId, friendId: target.id });
    saveLocalJson();
  }
  return target;
}

async function removeFriend(userId, friendId) {
  const fid = parseInt(friendId, 10);
  if (!fid) return;
  if (pool) {
    await pool.query("DELETE FROM friends WHERE user_id = $1 AND friend_id = $2", [userId, fid]);
    return;
  }
  mem.friends = mem.friends.filter(f => !(f.userId === userId && f.friendId === fid));
  saveLocalJson();
}

async function getFriends(userId) {
  if (!userId) return [];
  if (pool) {
    const res = await pool.query(
      `SELECT u.* FROM friends f
       JOIN users u ON u.id = f.friend_id
       WHERE f.user_id = $1
       ORDER BY u.username ASC`,
      [userId]
    );
    return res.rows.map(sanitizeUser);
  }
  const ids = mem.friends.filter(f => f.userId === userId).map(f => f.friendId);
  return mem.users.filter(u => ids.includes(u.id)).map(sanitizeUser);
}

async function recordLeaderboardRun(squadSize, timeSec, players, diff = "medium") {
  const n = Math.max(1, Math.min(6, squadSize));
  const t = Math.round(timeSec * 10) / 10;
  const dateLabel = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });

  if (pool) {
    await pool.query(
      "INSERT INTO leaderboard (squad_size, diff, time_sec, players_json, date_label) VALUES ($1, $2, $3, $4, $5)",
      [n, diff, t, JSON.stringify(players), dateLabel]
    );
    await pool.query(
      `DELETE FROM leaderboard WHERE id IN (
        SELECT id FROM leaderboard WHERE squad_size = $1 ORDER BY time_sec ASC OFFSET 10
      )`,
      [n]
    );
    return;
  }

  mem.leaderboard[n] = mem.leaderboard[n] || [];
  mem.leaderboard[n].push({ t, diff, pl: players, d: dateLabel });
  mem.leaderboard[n].sort((a, b) => a.t - b.t);
  mem.leaderboard[n] = mem.leaderboard[n].slice(0, 10);
  saveLocalJson();
}

async function getAllLeaderboards() {
  const out = { ranked: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  if (pool) {
    const rkRes = await pool.query(
      `SELECT id, username, elo, preferred_skin, total_wins, best_time
       FROM users WHERE elo >= 1000 ORDER BY elo DESC, total_wins DESC LIMIT 25`
    );
    out.ranked = rkRes.rows.map(r => ({
      username: r.username,
      elo: r.elo,
      rank: getRankFromElo(r.elo),
      skin: r.preferred_skin || 0,
      wins: r.total_wins || 0,
      bestTime: r.best_time
    }));

    const res = await pool.query("SELECT squad_size, diff, time_sec, players_json, date_label FROM leaderboard ORDER BY time_sec ASC");
    for (const r of res.rows) {
      if (out[r.squad_size] && out[r.squad_size].length < 10) {
        out[r.squad_size].push({ t: r.time_sec, diff: r.diff || "medium", pl: r.players_json, d: r.date_label });
      }
    }
    return out;
  }

  out.ranked = mem.users
    .filter(u => (u.elo || 0) >= 1000)
    .sort((a, b) => (b.elo || 0) - (a.elo || 0))
    .slice(0, 25)
    .map(u => ({
      username: u.username,
      elo: u.elo || 0,
      rank: getRankFromElo(u.elo || 0),
      skin: u.preferred_skin || 0,
      wins: u.total_wins || 0,
      bestTime: u.best_time ?? null
    }));

  for (let n = 1; n <= 6; n++) out[n] = mem.leaderboard[n] || [];
  return out;
}

async function getPatchNotes() {
  if (pool) {
    const res = await pool.query("SELECT version, date_label, is_latest, items_json FROM patch_notes ORDER BY sort_order ASC");
    return res.rows.map(r => ({
      version: r.version,
      date: r.date_label,
      latest: Boolean(r.is_latest),
      items: r.items_json
    }));
  }
  return mem.patch_notes.map(p => ({
    version: p.version,
    date: p.date_label,
    latest: Boolean(p.is_latest),
    items: p.items
  }));
}

async function getEncyclopedia() {
  if (pool) {
    const res = await pool.query("SELECT category, data_json FROM encyclopedia");
    const out = {};
    for (const r of res.rows) out[r.category] = r.data_json;
    return out;
  }
  return mem.encyclopedia;
}

module.exports = {
  initDb,
  verifyToken,
  registerUser,
  loginUser,
  getUserById,
  updateUserSkin,
  recordMatchStats,
  addFriend,
  removeFriend,
  getFriends,
  recordLeaderboardRun,
  getAllLeaderboards,
  getPatchNotes,
  getEncyclopedia
};