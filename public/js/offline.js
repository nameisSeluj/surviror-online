window.OfflineSolo = (function () {
  var loaded = false;
  var loadingPromise = null;
  var C = null, U = null, ENT = null, E = null;
  var room = null;
  var player = null;
  var timer = null;
  var snapCallback = null;

  function fetchFirstOk(urls, label) {
    var idx = 0;
    function next() {
      if (idx >= urls.length) {
        return Promise.reject(new Error("Fichier moteur introuvable : " + label));
      }
      var url = urls[idx++];
      return fetch(url).then(function (r) {
        if (!r.ok) return next();
        return r.text();
      }).catch(function () {
        return next();
      });
    }
    return next();
  }

  function loadScriptAsModule(relPath, cache) {
    var apiBase = (window.App && window.App.API_BASE) || "";
    var candidates = [
      "./game/" + relPath,
      "../game/" + relPath,
      "../../game/" + relPath,
      "/game/" + relPath
    ];
    if (apiBase) candidates.push(apiBase + "/game/" + relPath);

    return fetchFirstOk(candidates, relPath).then(function (code) {
      var mod = { exports: {} };
      var req = function (id) {
        if (id.indexOf("constants") !== -1) return cache.constants;
        if (id.indexOf("upgrades") !== -1) return cache.upgrades;
        if (id.indexOf("entities") !== -1 || id.indexOf("enemies") !== -1) return cache.entities;
        if (id.indexOf("engine") !== -1) return cache.engine;
        throw new Error("Module inconnu: " + id);
      };
      var fn = new Function("module", "exports", "require", code);
      fn(mod, mod.exports, req);
      return mod.exports;
    });
  }

  function ensureLoaded() {
    if (loaded) return Promise.resolve();
    if (loadingPromise) return loadingPromise;
    var cache = {};
    loadingPromise = loadScriptAsModule("constants.js", cache)
      .then(function (c) {
        cache.constants = c;
        C = c;
        return loadScriptAsModule("upgrades.js", cache);
      })
      .then(function (u) {
        cache.upgrades = u;
        U = u;
        return loadScriptAsModule("entities.js", cache);
      })
      .then(function (ent) {
        cache.entities = ent;
        cache.enemies = ent;
        ENT = ent;
        return loadScriptAsModule("engine.js", cache);
      })
      .then(function (e) {
        cache.engine = e;
        E = e;
        loaded = true;
      })
      .catch(function (err) {
        loadingPromise = null;
        throw err;
      });
    return loadingPromise;
  }

  function getFallbackEncyclopedia() {
    if (!C) return {};
    return {
      difficulties: C.DIFFICULTIES,
      ranks: C.RANKS,
      rarities: C.RARITIES,
      themes: C.MAP_THEMES,
      classes: C.CLASSES.map(function (c) { return { id: c.id, name: c.name, passive: c.passive, bonus: c.bonus }; }),
      upgrades: C.UPGRADES.map(function (u) { return { id: u.id, short: u.short, desc: u.desc(1) }; }),
      combos: C.COMBOS.map(function (c) {
        return {
          id: c.id, name: c.name, desc: c.desc,
          req: c.req.map(function (idx) { return (C.UPGRADES[idx] || {}).short || ("#" + idx); })
        };
      }),
      super_combos: C.SUPER_COMBOS.map(function (s) {
        return {
          id: s.id, name: s.name, desc: s.desc,
          req: s.req.map(function (idx) { return (C.COMBOS[idx] || {}).name || ("Combo #" + idx); })
        };
      }),
      map: { w: C.W, h: C.H, viewW: C.VIEW_W, viewH: C.VIEW_H, obstacles: C.MAP_OBSTACLES },
      enemies: C.ENEMIES_INFO,
      bosses: C.BOSSES_INFO,
      waves: (function () {
        var list = [];
        var maxW = C.MAX_WAVE || 50;
        var finalBoss = (C.BOSSES_INFO || []).find(function (b) { return b.id === 9; });
        for (var w = 1; w <= maxW; w++) {
          var active = (C.ENEMIES_INFO || []).filter(function (m) { return w >= m.waveMin; }).map(function (m) { return m.name; });
          var boss = "";
          var baseCount = Math.round(5 + w * 1.85);
          if (w === maxW) {
            boss = finalBoss ? finalBoss.name : "Malakor, l'Archinécromancien";
            baseCount = Math.round(10 + w * 0.6);
          } else if (w % 5 === 0) {
            boss = "Boss aléatoire";
            baseCount = Math.round(6 + w * 0.8);
          }
          var hpMult = ((1 + (w - 1) * 0.038) * Math.pow(1.34, Math.floor((w - 1) / 5))).toFixed(2);
          list.push({ wave: w, boss: boss, baseCount: baseCount, hpMult: hpMult, enemies: active });
        }
        return list;
      })()
    };
  }

  function pushSnapshot() {
    if (!room || !snapCallback) return;
    E.buildSnapshot(room, null);
  }

  function start(opts, onSnapshot) {
    snapCallback = onSnapshot;
    return ensureLoaded().then(function () {
      stop();
      var fakeWs = {
        readyState: 1,
        send: function (raw) {
          if (snapCallback) snapCallback(JSON.parse(raw));
        }
      };

      room = {
        code: "SOLO",
        st: "play",
        diff: (opts && opts.diff) || "medium",
        pl: [],
        E: [], B: [], G: [], X: [], ev: [], links: [], fullLink: 0,
        t: 0, eid: 0, frostT: 0, kills: 0, xp: 0, lvl: 1, need: 10,
        wave: 0, toSpawn: 0, spawnCd: 0, waveDelay: 0.8,
        paused: false, pausedBy: -1, recorded: false
      };

      player = E.createPlayer(fakeWs, 0, {
        userId: null,
        name: (opts && opts.name) || "Survivant",
        skin: (opts && opts.skin) || 0,
        rank: 0,
        elo: 0
      });
      room.pl.push(player);
      E.resetRoom(room);
      pushSnapshot();

      timer = setInterval(function () {
        if (!room || room.st !== "play") return;
        E.tickRoom(room, function () {});
        room.netTick = ((room.netTick || 0) + 1) % 2;
        var isEnd = room.st === "win" || room.st === "over";
        if (room.netTick === 0 || isEnd || player.ch !== null) {
          pushSnapshot();
        }
      }, Math.round(C.DT * 1000));
    });
  }

  function handleMessage(msg) {
    if (!room || !player) return;
    if (msg.t === "in") {
      player.dx = Math.max(-1, Math.min(1, Number(msg.x) || 0));
      player.dy = Math.max(-1, Math.min(1, Number(msg.y) || 0));
    } else if (msg.t === "dash" && room.st === "play" && !room.paused) {
      if (player.dc <= 0 && !player.down) {
        player.dsh = 0.16;
        player.dc = 1.6 * player.S.dashCd;
        player.invT = Math.max(player.invT, 0.24);
        room.ev.push([Math.round(player.x), Math.round(player.y), 13, 0]);
      }
    } else if (msg.t === "pause" && room.st === "play") {
      room.paused = !room.paused;
      room.pausedBy = room.paused ? 0 : -1;
      pushSnapshot();
    } else if (msg.t === "reroll" && room.st === "play" && player.ch) {
      if (U.rerollUpgrades(player, room.lvl)) pushSnapshot();
    } else if (msg.t === "pick" && room.st === "play" && player.ch) {
      var choice = player.ch[parseInt(msg.k, 10)];
      if (!choice) return;
      U.applyUpgrade(room, player, choice);
      player.invT = Math.max(player.invT, 0.6);
      player.pend = Math.max(0, player.pend - 1);
      if (player.pend > 0) U.offerUpgrades(player, room.lvl);
      else { player.ch = null; player.pickTimer = 0; }
      pushSnapshot();
    } else if (msg.t === "restart" && (room.st === "win" || room.st === "over")) {
      room.st = "play";
      E.resetRoom(room);
      pushSnapshot();
    } else if (msg.t === "chat") {
      var txt = String(msg.m || "").trim().slice(0, 140);
      if (txt && snapCallback) {
        snapCallback({ t: "chat", sys: false, i: 0, name: player.name, skin: player.skin, text: txt, ts: Date.now() });
      }
    }
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    room = null;
    player = null;
  }

  return {
    ensureLoaded: ensureLoaded,
    getFallbackEncyclopedia: getFallbackEncyclopedia,
    start: start,
    handleMessage: handleMessage,
    stop: stop
  };
})();