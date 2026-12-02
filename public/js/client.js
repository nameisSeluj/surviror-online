(function () {
  var cv = document.getElementById("c");
  var ctx = cv.getContext("2d");
  var W = 800, H = 560;

  var USE_TEST_SERVER = true;
  var RAILWAY_HTTP = USE_TEST_SERVER
    ? "https://surviror-online-test.up.railway.app"
    : "https://surviror-online-production.up.railway.app";
  var isDesktop = location.protocol === "file:" || location.hostname === "127.0.0.1" || location.hostname === "localhost";
  var API_BASE = isDesktop ? RAILWAY_HTTP : "";
  var WS_URL = isDesktop
    ? RAILWAY_HTTP.replace(/^http/, "ws")
    : ((location.protocol === "https:" ? "wss://" : "ws://") + location.host);

  var App = window.App = {
    ws: null,
    S: null,
    isOffline: false,
    vis: [],
    visE: {},
    visOa: 0,
    snapElapsed: 0,
    cam: { x: 0, y: 0 },
    token: "",
    user: null,
    friends: [],
    friendRequests: { incoming: [], outgoing: [] },
    activeGame: null,
    chatLog: [],
    guestNick: "",
    selectedSkin: 0,
    urlRoom: (new URLSearchParams(location.search).get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4),
    lb: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], ranked: [] },
    patchNotes: [],
    ency: {},
    tabHeld: false,
    API_BASE: API_BASE,

    fmt: function (s) {
      s = Math.floor(s || 0);
      return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
    },
    pName: function (i) {
      return (App.S && App.S.names && App.S.names[i]) ? App.S.names[i] : ("J" + (i + 1));
    },
    send: function (obj) {
      if (App.isOffline && window.OfflineSolo) {
        OfflineSolo.handleMessage(obj);
        return;
      }
      if (App.ws && App.ws.readyState === 1) App.ws.send(JSON.stringify(obj));
    },
    setSkin: function (sk) {
      App.selectedSkin = sk;
      try { localStorage.setItem("sq-skin", String(sk)); } catch (e) {}
    },
    setGuestNick: function (nick) {
      App.guestNick = String(nick || "").trim().slice(0, 24);
      try { localStorage.setItem("sq-nick", App.guestNick); } catch (e) {}
    },
    authenticate: function (mode, username, password, cb) {
      fetch(API_BASE + "/api/auth/" + mode, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username, password: password, skin: App.selectedSkin })
      })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (data.error) return cb(data.error);
          App.token = data.token;
          App.user = data.user;
          App.friends = data.friends || [];
          App.friendRequests = data.friendRequests || { incoming: [], outgoing: [] };
          App.activeGame = data.activeGame || null;
          App.selectedSkin = data.user.skin || 0;
          try { localStorage.setItem("sq-token", App.token); } catch (e) {}
          cb(null);
        })
        .catch(function () { cb("Erreur réseau"); });
    },
    refreshFriends: function (cb) {
      if (!App.token) return cb && cb();
      fetch(API_BASE + "/api/friends", { headers: { Authorization: "Bearer " + App.token } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d) {
            if (d.friends) App.friends = d.friends;
            if (d.friendRequests) App.friendRequests = d.friendRequests;
          }
          if (cb) cb();
        })
        .catch(function () { if (cb) cb(); });
    },
    addFriend: function (username, cb) {
      fetch(API_BASE + "/api/friends/add", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + App.token },
        body: JSON.stringify({ username: username })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.error) return cb(d.error, null);
          App.friends = d.friends || [];
          if (d.friendRequests) App.friendRequests = d.friendRequests;
          cb(null, d.info || null);
        })
        .catch(function () { cb("Erreur réseau", null); });
    },
    acceptFriend: function (fromId, cb) {
      fetch(API_BASE + "/api/friends/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + App.token },
        body: JSON.stringify({ fromId: fromId })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.friends) App.friends = d.friends;
          if (d.friendRequests) App.friendRequests = d.friendRequests;
          if (cb) cb(d.error || null);
        })
        .catch(function () { if (cb) cb("Erreur réseau"); });
    },
    declineFriend: function (otherId, cb) {
      fetch(API_BASE + "/api/friends/decline", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + App.token },
        body: JSON.stringify({ userId: otherId })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.friends) App.friends = d.friends;
          if (d.friendRequests) App.friendRequests = d.friendRequests;
          if (cb) cb(d.error || null);
        })
        .catch(function () { if (cb) cb("Erreur réseau"); });
    },
    removeFriend: function (friendId, cb) {
      fetch(API_BASE + "/api/friends/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + App.token },
        body: JSON.stringify({ friendId: friendId })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.friends) App.friends = d.friends;
          if (d.friendRequests) App.friendRequests = d.friendRequests;
          if (cb) cb();
        })
        .catch(function () { if (cb) cb(); });
    },
    logout: function () {
      App.token = "";
      App.user = null;
      App.friends = [];
      App.friendRequests = { incoming: [], outgoing: [] };
      App.activeGame = null;
      try { localStorage.removeItem("sq-token"); } catch (e) {}
      UI.clearKeys();
      UI.showHome(App);
    },
    openWs: function (onOpenFn) {
      if (App.isOffline && window.OfflineSolo) {
        OfflineSolo.stop();
        App.isOffline = false;
      }
      if (App.ws) { try { App.ws.close(); } catch (e) {} }
      App.chatLog = [];
      App.vis = [];
      App.visE = {};
      lastHp = [];
      lastEHp = {};
      UI.toast("Connexion au serveur…", "#e5a93c");
      var ws;
      try {
        ws = new WebSocket(WS_URL);
      } catch (e) {
        UI.showHome(App, "Erreur WebSocket : " + e.message);
        return;
      }
      App.ws = ws;
      var opened = false;
      ws.onopen = function () {
        opened = true;
        onOpenFn();
      };
      ws.onerror = function () {
        if (App.ws === ws && !opened) {
          App.ws = null;
          UI.showHome(App, "Impossible de joindre le serveur (" + WS_URL + ").");
        }
      };
      ws.onmessage = function (ev) {
        var d = JSON.parse(ev.data);
        if (d.t === "err") {
          ws.close(); App.ws = null; App.S = null; App.activeGame = null;
          UI.clearKeys(); UI.showHome(App, d.m);
          return;
        }
        if (d.t === "user" && d.user) {
          App.user = d.user;
          return;
        }
        if (d.t === "chat") {
          App.chatLog.push(d);
          if (App.chatLog.length > 40) App.chatLog.shift();
          if (!d.sys && App.S && d.i !== App.S.me && window.SoundFX) SoundFX.chat();
          UI.renderChat(App);
          return;
        }
        if (d.t === "social_sync") {
          var prevIncoming = (App.friendRequests && App.friendRequests.incoming) ? App.friendRequests.incoming.length : 0;
          App.friends = d.friends || [];
          App.friendRequests = d.friendRequests || { incoming: [], outgoing: [] };
          if (App.friendRequests.incoming.length > prevIncoming && window.UI) {
            UI.toast("Nouvelle demande d'ami reçue !", "#59b878");
          }
          return;
        }
        onSnapshot(d);
      };
      ws.onclose = function () {
        if (App.ws === ws) {
          var wasInGame = App.S && App.S.st === "play";
          App.ws = null; App.S = null; App.vis = []; App.visE = {};
          UI.clearKeys();
          UI.showHome(App, wasInGame ? "Connexion interrompue — clique sur Reprendre." : "Connexion fermée.");
        }
      };
    },
    connectAndEnter: function (action, code) {
      App.openWs(function () {
        App.send({ t: action, c: code, token: App.token, n: App.guestNick, sk: App.selectedSkin });
      });
    },
    rejoinActiveGame: function (code, rjKey) {
      App.openWs(function () {
        App.send({ t: "rejoin", c: code, rjKey: rjKey, token: App.token });
      });
    },
    startOfflineSolo: function (diff) {
      if (!window.OfflineSolo) {
        UI.showHome(App, "Module hors ligne indisponible.");
        return;
      }
      if (App.ws) { try { App.ws.close(); } catch (e) {} App.ws = null; }
      App.isOffline = true;
      App.chatLog = [{ sys: true, text: "Mode Solo Hors Ligne actif (aucune connexion serveur)." }];
      App.vis = [];
      App.visE = {};
      lastHp = [];
      lastEHp = {};
      var nick = (App.user && App.user.username) || App.guestNick || "Survivant";
      var snapHandler = function (d) {
        if (!d) return;
        if (d.t === "chat") {
          App.chatLog.push(d);
          if (App.chatLog.length > 40) App.chatLog.shift();
          UI.renderChat(App);
          return;
        }
        onSnapshot(d);
      };

      Promise.resolve()
        .then(function () {
          return OfflineSolo.start({
            diff: diff || "medium",
            name: nick,
            skin: App.selectedSkin
          }, snapHandler);
        })
        .catch(function (err) {
          console.error("[OfflineSolo] Erreur démarrage :", err);
          App.isOffline = false;
          UI.showHome(App, "Erreur mode hors ligne : " + (err && err.message ? err.message : "échec du chargement"));
        });
    },
    leaveRoom: function () {
      if (App.isOffline && window.OfflineSolo) {
        OfflineSolo.stop();
        App.isOffline = false;
      }
      if (App.ws) { var old = App.ws; App.ws = null; try { old.close(); } catch (e) {} }
      App.S = null; App.vis = []; App.visE = {}; lastHp = []; lastEHp = {}; App.tabHeld = false; App.activeGame = null;
      try {
        localStorage.removeItem("sq-rj-code");
        localStorage.removeItem("sq-rj-key");
      } catch (e) {}
      Render.resetFx(); UI.clearKeys();
      history.replaceState(null, "", location.pathname);
      UI.showHome(App);
    }
  };

  var savedRjCode = "", savedRjKey = "";
  try {
    App.token = localStorage.getItem("sq-token") || "";
    App.guestNick = localStorage.getItem("sq-nick") || "";
    App.selectedSkin = parseInt(localStorage.getItem("sq-skin"), 10) || 0;
    savedRjCode = localStorage.getItem("sq-rj-code") || "";
    savedRjKey = localStorage.getItem("sq-rj-key") || "";
  } catch (e) {}

  var lastHp = [], lastEHp = {};
  var snapStamp = 0;
  var snapTime = performance.now();
  var snapInterval = 0.05;

  function onSnapshot(d) {
    var now = performance.now();
    var dtSnap = (now - snapTime) / 1000;
    if (dtSnap > 0.015 && dtSnap < 0.25) {
      snapInterval = snapInterval * 0.7 + dtSnap * 0.3;
    }
    snapTime = now;
    App.snapElapsed = 0;

    var targetOa = d.oa || 0;
    if (Math.abs(targetOa - App.visOa) > 0.45) App.visOa = targetOa;

    if (d.lb) App.lb = d.lb;
    if (!App.isOffline && d.code && App.urlRoom !== d.code) {
      App.urlRoom = d.code;
      history.replaceState(null, "", "?room=" + d.code);
    }

    if (!App.isOffline && d.st === "play" && d.code && d.rjKey) {
      App.activeGame = { code: d.code, rjKey: d.rjKey, wave: d.wv };
      try {
        localStorage.setItem("sq-rj-code", d.code);
        localStorage.setItem("sq-rj-key", d.rjKey);
      } catch (e) {}
    } else if (d.st === "win" || d.st === "over") {
      App.activeGame = null;
      try {
        localStorage.removeItem("sq-rj-code");
        localStorage.removeItem("sq-rj-key");
      } catch (e) {}
    }

    (d.ev || []).forEach(function (v) {
      var evType = v[2];
      if (evType === 5 || (evType === 6 && v[3] !== undefined)) {
        var isSup = evType === 6;
        Render.burst(v[0], v[1], isSup ? "#e05656" : "#e5a93c", isSup ? 32 : 20, false);
        Render.addRing(v[0], v[1], isSup ? 95 : 65, isSup ? "#e05656" : "#e5a93c", 3.5);
        if (v[3] === d.me) {
          if (isSup) {
            var supObj = App.ency && App.ency.super_combos && App.ency.super_combos[v[4]];
            UI.toast("✦ " + (supObj ? supObj.name : "SUPER-COMBO ACTIVÉ !"), "#ff4d4d");
          } else {
            var cmbObj = App.ency && App.ency.combos && App.ency.combos[v[4]];
            var lvlTxt = (v[5] && v[5] > 1) ? (" Niv. " + v[5]) : "";
            UI.toast("★ " + (cmbObj ? cmbObj.name + lvlTxt : "COMBO ACTIVÉ !"), "#ffd166");
          }
          if (window.SoundFX) SoundFX.combo(isSup);
        }
        return;
      }
      if (evType === 7) { Render.addRing(v[0], v[1], v[3] || 85, "#ff9f1c", 3); return; }
      if (evType === 8) {
        Render.addFloat(v[0], v[1] - 14, "CRIT !", "#ffd166");
        if (window.SoundFX) SoundFX.crit();
        return;
      }
      if (evType === 10) {
        if (v[3] === d.me && window.SoundFX) SoundFX.shoot();
        return;
      }
      if (evType === 11) {
        if (v[3] === d.me) {
          if (window.SoundFX) SoundFX.hurt();
          if (window.Render && Render.triggerHurt) Render.triggerHurt();
        }
        return;
      }
      if (evType === 12) {
        if (v[3] === d.me && window.SoundFX) SoundFX.gem();
        return;
      }
      if (evType === 13) {
        if (v[3] === d.me && window.SoundFX) SoundFX.dash();
        return;
      }

      var col = Sprites.EC[evType] || "#c94a4a";
      Render.burst(v[0], v[1], col, evType === 4 ? 36 : 8, true);
      if (evType === 4) Render.FX.shake = 10;
      if (window.SoundFX) SoundFX.kill(evType === 4);
    });

    if (App.vis.length > d.p.length) App.vis.length = d.p.length;
    d.p.forEach(function (p, i) {
      if (lastHp[i] !== undefined && p[2] < lastHp[i]) {
        if (i === d.me) Render.FX.shake = 6;
        if (App.vis[i]) Render.addFloat(App.vis[i].x, App.vis[i].y - 16, "-" + Math.ceil(lastHp[i] - p[2]), "#d94e4e");
      }
      lastHp[i] = p[2];

      var v = App.vis[i];
      if (!v) {
        App.vis[i] = { x: p[0], y: p[1], sx: p[0], sy: p[1], tx: p[0], ty: p[1], vx: 0, vy: 0, recoil: 0, sc: p[13] };
      } else {
        var jump = Math.hypot(p[0] - v.x, p[1] - v.y);
        if (jump > 130) {
          v.x = v.sx = v.tx = p[0];
          v.y = v.sy = v.ty = p[1];
        } else {
          v.sx = v.x;
          v.sy = v.y;
          v.tx = p[0];
          v.ty = p[1];
        }
        if (p[13] !== v.sc) {
          v.sc = p[13];
          v.recoil = 1;
        }
      }
    });

    snapStamp++;
    d.E.forEach(function (e, idx) {
      var eid = e[7] !== undefined ? e[7] : ("i_" + idx);
      var prev = App.visE[eid];
      var hitFlash = (lastEHp[eid] !== undefined && e[3] < lastEHp[eid]) ? 0.08 : (prev ? prev.flash : 0);
      lastEHp[eid] = e[3];

      if (!prev) {
        App.visE[eid] = { x: e[0], y: e[1], sx: e[0], sy: e[1], tx: e[0], ty: e[1], flash: hitFlash, seen: snapStamp };
      } else {
        if (Math.hypot(e[0] - prev.x, e[1] - prev.y) > 120) {
          prev.x = prev.sx = prev.tx = e[0];
          prev.y = prev.sy = prev.ty = e[1];
        } else {
          prev.sx = prev.x; prev.sy = prev.y;
          prev.tx = e[0]; prev.ty = e[1];
        }
        prev.flash = hitFlash;
        prev.seen = snapStamp;
      }
    });
    for (var oldId in App.visE) {
      if (App.visE[oldId].seen !== snapStamp) {
        delete App.visE[oldId];
        delete lastEHp[oldId];
      }
    }

    if (App.S && d.st === "play" && d.wv > App.S.wv) {
      UI.toast(d.wv === 50 ? "VAGUE FINALE 50 !" : ("Vague " + d.wv), d.wv % 5 === 0 ? "#d94e4e" : "#e5a93c");
      if (window.desktopAPI) {
        window.desktopAPI.updatePresence(
          (App.isOffline ? "Solo Hors Ligne" : "En combat") + " — Vague " + d.wv + " / 50",
          App.isOffline ? "Partie locale" : ("Escouade de " + d.p.length + " joueur" + (d.p.length > 1 ? "s" : ""))
        );
      }
    }

    App.S = d;
    UI.updateFromState(App, d);
  }

  var keys = {}, ptr = null, lastIn = "", idle = 0;
  var pickMap = { Digit1: 0, Numpad1: 0, "1": 0, "&": 0, Digit2: 1, Numpad2: 1, "2": 1, "é": 1, Digit3: 2, Numpad3: 2, "3": 2, '"': 2 };

  function getKeyConfig() {
    return (window.SoundFX && SoundFX.settings && SoundFX.settings.keys) || {
      up: "z", down: "s", left: "q", right: "d", dash: " ", pause: "p", reroll: "r", tab: "Tab"
    };
  }

  function matchBind(e, bindVal) {
    if (!bindVal) return false;
    if (bindVal === " ") return e.key === " " || e.code === "Space";
    return e.key.toLowerCase() === String(bindVal).toLowerCase();
  }

  document.addEventListener("keydown", function (e) {
    if (UI.handleKeyRebind(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;

    var cfg = getKeyConfig();
    if (e.key === "Enter" && App.S && App.S.st === "play") {
      var chatIn = document.getElementById("gameChatIn");
      if (chatIn) { e.preventDefault(); chatIn.focus(); return; }
    }
    if (matchBind(e, cfg.tab) || e.key === "Tab") {
      e.preventDefault();
      if (App.S && App.S.st === "play" && !App.tabHeld) { App.tabHeld = true; UI.updateTabModal(App); }
      return;
    }
    if (e.key === "Escape") { UI.closeModals(); if (App.tabHeld) { App.tabHeld = false; UI.updateTabModal(App); } }

    keys[e.key.toLowerCase()] = 1;
    keys[e.key] = 1;
    if (e.key === " ") e.preventDefault();

    if (App.S && App.S.st === "play" && matchBind(e, cfg.pause)) App.send({ t: "pause" });
    if (App.S && App.S.ch && matchBind(e, cfg.reroll) && (App.S.rr || 0) > 0) App.send({ t: "reroll" });
    var slot = pickMap[e.code] !== undefined ? pickMap[e.code] : pickMap[e.key];
    if (App.S && App.S.ch && slot !== undefined) App.send({ t: "pick", k: slot });
    if (matchBind(e, cfg.dash) || e.key === "Shift") App.send({ t: "dash" });
  });

  document.addEventListener("keyup", function (e) {
    var cfg = getKeyConfig();
    if (matchBind(e, cfg.tab) || e.key === "Tab") {
      e.preventDefault();
      App.tabHeld = false;
      UI.updateTabModal(App);
      return;
    }
    keys[e.key.toLowerCase()] = 0;
    keys[e.key] = 0;
  });

  var joyZone = document.getElementById("joyZone");
  var joyKnob = document.getElementById("joyKnob");
  var joyVec = { x: 0, y: 0 }, joyTouchId = null;

  function updateJoystick(clientX, clientY) {
    var rect = joyZone.getBoundingClientRect();
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    var maxR = rect.width * 0.36;
    var dx = clientX - cx;
    var dy = clientY - cy;
    var dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joyKnob.style.transform = "translate(" + dx + "px," + dy + "px)";
    joyVec.x = dist > 6 ? dx / maxR : 0;
    joyVec.y = dist > 6 ? dy / maxR : 0;
  }

  function resetJoystick() {
    joyTouchId = null;
    joyVec.x = 0;
    joyVec.y = 0;
    joyKnob.style.transform = "translate(0px,0px)";
  }

  joyZone.addEventListener("touchstart", function (e) {
    e.preventDefault();
    var t = e.changedTouches[0];
    joyTouchId = t.identifier;
    updateJoystick(t.clientX, t.clientY);
  }, { passive: false });

  joyZone.addEventListener("touchmove", function (e) {
    e.preventDefault();
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId) {
        updateJoystick(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
        break;
      }
    }
  }, { passive: false });

  joyZone.addEventListener("touchend", function (e) {
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId) { resetJoystick(); break; }
    }
  });
  joyZone.addEventListener("touchcancel", resetJoystick);

  document.getElementById("dash").addEventListener("pointerdown", function (e) { e.preventDefault(); App.send({ t: "dash" }); });
  document.getElementById("mobPause").addEventListener("pointerdown", function (e) { e.preventDefault(); App.send({ t: "pause" }); });
  document.getElementById("mobTab").addEventListener("pointerdown", function (e) {
    e.preventDefault();
    App.tabHeld = !App.tabHeld;
    UI.updateTabModal(App);
  });

  function canvasScreenPos(e) {
    var r = cv.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * W / r.width,
      y: (e.clientY - r.top) * H / r.height
    };
  }
  cv.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "touch" && e.button === 0) {
      ptr = canvasScreenPos(e);
    }
  });
  window.addEventListener("pointermove", function (e) {
    if (ptr && e.pointerType !== "touch") {
      ptr = canvasScreenPos(e);
    }
  });
  window.addEventListener("pointerup", function (e) {
    if (e.pointerType !== "touch") ptr = null;
  });
  window.addEventListener("pointercancel", function () { ptr = null; });
  window.addEventListener("blur", function () { ptr = null; keys = {}; });

  setInterval(function () {
    if (!App.S) return;
    var cfg = getKeyConfig();
    var dx = 0, dy = 0;
    if (keys.ArrowLeft || keys[cfg.left]) dx--;
    if (keys.ArrowRight || keys[cfg.right]) dx++;
    if (keys.ArrowUp || keys[cfg.up]) dy--;
    if (keys.ArrowDown || keys[cfg.down]) dy++;

    if (joyVec.x !== 0 || joyVec.y !== 0) {
      dx = joyVec.x;
      dy = joyVec.y;
    } else if (dx === 0 && dy === 0) {
      var v = App.vis[App.S.me];
      if (ptr && v) {
        var cam = App.cam || { x: 0, y: 0 };
        var worldX = ptr.x + cam.x;
        var worldY = ptr.y + cam.y;
        var ex = worldX - v.x;
        var ey = worldY - v.y;
        var l = Math.hypot(ex, ey);
        if (l > 10) {
          dx = ex / l;
          dy = ey / l;
        }
      }
    }

    var mag = Math.hypot(dx, dy);
    if (mag > 1) { dx /= mag; dy /= mag; }

    var k = dx.toFixed(2) + "," + dy.toFixed(2);
    if (k !== lastIn || ++idle > 10) { lastIn = k; idle = 0; App.send({ t: "in", x: dx, y: dy }); }
  }, 33);

  var lastFrame = performance.now();
  function loop(now) {
    var dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    var FX = Render.FX;
    var isPaused = Boolean(App.S && App.S.pz);

    if (!isPaused) {
      App.snapElapsed = Math.min(0.085, (now - snapTime) / 1000);
      if (App.S && App.S.st === "play") App.visOa += 3.1 * dt;

      FX.shake = Math.max(0, FX.shake - dt * 32);
      FX.PA = FX.PA.filter(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt; return p.l > 0; });
      FX.RINGS = FX.RINGS.filter(function (rg) { rg.r += (rg.rm - rg.r) * Math.min(1, dt * 10); rg.l -= dt; return rg.l > 0; });
      FX.FLOATS = FX.FLOATS.filter(function (fl) { fl.y -= 22 * dt; fl.l -= dt; return fl.l > 0; });
    }

    if (App.S) {
      var alpha = isPaused ? 1 : Math.min(1, (now - snapTime) / Math.max(25, snapInterval * 1000));

      for (var i = 0; i < App.S.p.length; i++) {
        var p = App.S.p[i];
        var v = App.vis[i];
        if (!v) continue;
        var nx = v.sx + (v.tx - v.sx) * alpha;
        var ny = v.sy + (v.ty - v.sy) * alpha;
        v.vx = (nx - v.x) / Math.max(0.008, dt);
        v.vy = (ny - v.y) / Math.max(0.008, dt);
        v.x = nx;
        v.y = ny;
        v.recoil = Math.max(0, (v.recoil || 0) - dt * 8);

        var T = FX.TR[i];
        if (App.S.st === "play" && !p[4] && !isPaused) {
          T.push({ x: v.x, y: v.y });
          if (T.length > 14) T.shift();
        } else if (p[4]) {
          T.length = 0;
        }
      }

      for (var eid in App.visE) {
        var ve = App.visE[eid];
        ve.x = ve.sx + (ve.tx - ve.sx) * alpha;
        ve.y = ve.sy + (ve.ty - ve.sy) * alpha;
        if (!isPaused && ve.flash > 0) ve.flash = Math.max(0, ve.flash - dt);
      }
    }

    Render.drawFrame(ctx, App, now / 1000);
    requestAnimationFrame(loop);
  }

  var meUrl = API_BASE + "/api/auth/me?code=" + encodeURIComponent(savedRjCode) + "&rj=" + encodeURIComponent(savedRjKey);
  Promise.all([
    fetch(API_BASE + "/api/data").then(function (r) { return r.json(); }).catch(function () { return null; }),
    fetch(meUrl, App.token ? { headers: { Authorization: "Bearer " + App.token } } : {}).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
    window.OfflineSolo ? OfflineSolo.ensureLoaded().catch(function () {}) : Promise.resolve()
  ]).then(function (res) {
    if (res[0]) {
      App.lb = res[0].leaderboard || App.lb;
      App.patchNotes = res[0].patchNotes || [];
      App.ency = res[0].encyclopedia || {};
    } else if (window.OfflineSolo) {
      App.ency = OfflineSolo.getFallbackEncyclopedia();
    }
    if (res[1]) {
      if (res[1].user) {
        App.user = res[1].user;
        App.friends = res[1].friends || [];
        App.friendRequests = res[1].friendRequests || { incoming: [], outgoing: [] };
        App.selectedSkin = res[1].user.skin || 0;
      }
      if (res[1].activeGame) {
        App.activeGame = res[1].activeGame;
      }
    }
    UI.showHome(App);
    requestAnimationFrame(loop);
  });
})();