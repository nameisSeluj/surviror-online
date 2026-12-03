window.UI = (function () {
  var leftHud = document.getElementById("leftHud");
  var rightHud = document.getElementById("rightHud");
  var ov = document.getElementById("ov");
  var pk = document.getElementById("pk");
  var tt = document.getElementById("tt");
  var tabModal = document.getElementById("tabModal");
  var subModal = document.getElementById("subModal");
  var canvasEl = document.getElementById("c");

  if (subModal) subModal.style.zIndex = "1000";
  if (tabModal) tabModal.style.zIndex = "950";

  var lobbyKey = "", endKey = "", leftKey = "", rightKey = "", pickKey = "", pauseKey = "";
  var listeningAction = null;
  var rightStatsBox = null;
  var rightChatBox = null;
  var hudsVisible = false;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function protectInput(inp) {
    if (!inp || inp.dataset.protected) return;
    inp.dataset.protected = "1";
    var stop = function (e) { e.stopPropagation(); };
    inp.addEventListener("keydown", stop);
    inp.addEventListener("keyup", stop);
    inp.addEventListener("keypress", stop);
  }

  function protectAllInputs(root) {
    var list = (root || document).querySelectorAll("input, select, textarea");
    for (var i = 0; i < list.length; i++) protectInput(list[i]);
  }

  // Calcule la taille exacte au ratio 800:560 pour occuper toute la largeur sans jamais aplatir
  function syncViewportLayout() {
    if (!canvasEl) return;
    var hudW = window.innerWidth < 1280 ? 205 : 225;

    if (hudsVisible) {
      if (leftHud) {
        leftHud.style.position = "fixed";
        leftHud.style.left = "6px";
        leftHud.style.right = "auto";
        leftHud.style.top = "6px";
        leftHud.style.bottom = "6px";
        leftHud.style.width = hudW + "px";
        leftHud.style.maxWidth = hudW + "px";
        leftHud.style.minWidth = hudW + "px";
        leftHud.style.maxHeight = "calc(100vh - 12px)";
        leftHud.style.overflowY = "auto";
        leftHud.style.boxSizing = "border-box";
        leftHud.style.zIndex = "20";
      }
      if (rightHud) {
        rightHud.style.position = "fixed";
        rightHud.style.right = "6px";
        rightHud.style.left = "auto";
        rightHud.style.top = "6px";
        rightHud.style.bottom = "6px";
        rightHud.style.width = hudW + "px";
        rightHud.style.maxWidth = hudW + "px";
        rightHud.style.minWidth = hudW + "px";
        rightHud.style.maxHeight = "calc(100vh - 12px)";
        rightHud.style.overflowY = "auto";
        rightHud.style.boxSizing = "border-box";
        rightHud.style.zIndex = "20";
      }
    }

    var availW = hudsVisible ? Math.max(320, window.innerWidth - (hudW * 2) - 28) : (window.innerWidth - 12);
    var availH = window.innerHeight - 12;
    var targetW = Math.min(availW, availH * (800 / 560));
    var targetH = targetW * (560 / 800);

    canvasEl.style.position = "fixed";
    canvasEl.style.left = "50%";
    canvasEl.style.top = "50%";
    canvasEl.style.transform = "translate(-50%, -50%)";
    canvasEl.style.width = Math.round(targetW) + "px";
    canvasEl.style.height = Math.round(targetH) + "px";
    canvasEl.style.maxWidth = "none";
    canvasEl.style.maxHeight = "none";
    canvasEl.style.margin = "0";
    canvasEl.style.zIndex = "5";
  }

  window.addEventListener("resize", syncViewportLayout);

  function setSideHudsVisible(show) {
    hudsVisible = Boolean(show);
    if (show) {
      leftHud.classList.add("active");
      rightHud.classList.add("active");
      syncViewportLayout();
      ensureRightHudContainers();
    } else {
      leftHud.classList.remove("active");
      rightHud.classList.remove("active");
      leftHud.innerHTML = "";
      rightHud.innerHTML = "";
      rightStatsBox = null;
      rightChatBox = null;
      syncViewportLayout();
    }
  }

  function clearKeys() {
    lobbyKey = endKey = leftKey = rightKey = pickKey = pauseKey = "";
    setSideHudsVisible(false);
    pk.style.display = "none";
    tabModal.style.display = "none";
  }

  function toast(txt, col) {
    var el = document.createElement("div");
    el.className = "t";
    el.style.color = col || "#e5a93c";
    el.style.borderColor = col || "#e5a93c";
    el.textContent = txt;
    tt.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2150);
  }

  function closeModals() {
    listeningAction = null;
    subModal.style.display = "none";
    subModal.innerHTML = "";
  }

  function handleKeyRebind(rawKey) {
    if (!listeningAction) return false;
    if (rawKey !== "Escape" && window.SoundFX) {
      SoundFX.settings.keys[listeningAction] = rawKey.length === 1 ? rawKey.toLowerCase() : rawKey;
      SoundFX.saveSettings();
    }
    listeningAction = null;
    showSettings();
    return true;
  }

  function formatKeyLabel(k) {
    if (k === " ") return "ESPACE";
    if (k === "Tab") return "TAB";
    return String(k || "").toUpperCase();
  }

  function rankBadge(App, rankIdx, elo) {
    var ranks = (App.ency && App.ency.ranks) || [];
    var rk = ranks[rankIdx || 0] || { name: "Non classé", col: "#8c8275" };
    var eloTxt = elo > 0 ? " (" + elo + " Elo)" : "";
    return '<span class="rank-pill" style="color:' + rk.col + '">' + esc(rk.name) + eloTxt + "</span>";
  }

  function buildSkinSelect(App, id, selectedIdx, takenMap) {
    var classes = (App.ency && App.ency.classes) || [];
    var opts = classes.map(function (cl, idx) {
      var cid = cl.id !== undefined ? cl.id : idx;
      var takenBy = takenMap && takenMap[cid];
      var label = takenBy
        ? (cl.name + " (Prise par " + takenBy + ")")
        : (cl.name + " — " + cl.bonus);
      return '<option value="' + cid + '"' + (cid === selectedIdx ? " selected" : "") + (takenBy ? " disabled" : "") + ">" + esc(label) + "</option>";
    }).join("");
    return '<select id="' + id + '">' + opts + "</select>";
  }

  function formatChatLines(App) {
    var log = (App && App.chatLog) || [];
    if (!log.length) {
      return '<div class="chat-msg sys">Aucun message. Discute avec ton escouade !</div>';
    }
    return log.map(function (m) {
      if (m.sys) return '<div class="chat-msg sys">• ' + esc(m.text) + "</div>";
      var col = Sprites.CO[(m.i || 0) % 6];
      return '<div class="chat-msg"><b style="color:' + col + '">' + esc(m.name) + " :</b> " + esc(m.text) + "</div>";
    }).join("");
  }

  function renderChat(App) {
    var logs = document.querySelectorAll(".chat-log");
    var html = formatChatLines(App);
    for (var i = 0; i < logs.length; i++) {
      logs[i].innerHTML = html;
      logs[i].scrollTop = logs[i].scrollHeight;
    }
  }

  function ensureRightHudContainers() {
    if (!rightStatsBox) {
      rightStatsBox = document.createElement("div");
      rightStatsBox.style.display = "flex";
      rightStatsBox.style.flexDirection = "column";
      rightStatsBox.style.gap = "7px";
      rightHud.appendChild(rightStatsBox);
    }
    if (!rightChatBox) {
      rightChatBox = document.createElement("div");
      rightChatBox.className = "hud-sec";
      rightChatBox.style.flexShrink = "0";
      rightChatBox.innerHTML =
        '<div class="hud-title"><span>Chat Escouade</span><span>[Entrée]</span></div>' +
        '<div class="chat-box">' +
          '<div class="chat-log">' + formatChatLines(window.App) + "</div>" +
          '<form class="chat-form" id="gameChatForm">' +
            '<input id="gameChatIn" type="text" autocomplete="off" spellcheck="false" maxlength="140" placeholder="Écrire un message…">' +
            '<button type="submit">OK</button>' +
          "</form>" +
        "</div>";
      rightHud.appendChild(rightChatBox);

      var inp = document.getElementById("gameChatIn");
      protectInput(inp);
      var form = document.getElementById("gameChatForm");
      form.onsubmit = function (e) {
        e.preventDefault();
        if (window.App && inp.value.trim()) {
          window.App.send({ t: "chat", m: inp.value.trim() });
          inp.value = "";
        }
        inp.blur();
      };
    }
  }

  function extractInventory(d) {
    var me = d.p && d.p[d.me];
    var raw = d.inv !== undefined ? d.inv : (d.upgrades !== undefined ? d.upgrades : (me && me.inv));
    var items = [];
    var total = 0;

    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var entry = raw[i];
        if (entry == null) continue;
        if (typeof entry === "number" || typeof entry === "string") {
          var n = Number(entry) || 0;
          if (n > 0) {
            items.push({ idx: i, cnt: n });
            total += n;
          }
        } else if (Array.isArray(entry)) {
          var cArr = Number(entry[1]) || 0;
          if (cArr > 0) {
            items.push({ idx: Number(entry[0]), cnt: cArr });
            total += cArr;
          }
        } else if (typeof entry === "object") {
          var idObj = entry.id !== undefined ? entry.id : (entry.idx !== undefined ? entry.idx : entry.u);
          var cObj = Number(entry.cnt !== undefined ? entry.cnt : (entry.count !== undefined ? entry.count : (entry.lvl || 1)));
          if (idObj !== undefined && cObj > 0) {
            items.push({ idx: Number(idObj), cnt: cObj });
            total += cObj;
          }
        }
      }
    } else if (raw && typeof raw === "object") {
      var keys = Object.keys(raw);
      for (var k = 0; k < keys.length; k++) {
        var idx = parseInt(keys[k], 10);
        var cnt = Number(raw[keys[k]]) || 0;
        if (!isNaN(idx) && cnt > 0) {
          items.push({ idx: idx, cnt: cnt });
          total += cnt;
        }
      }
    }
    return { total: total, items: items };
  }

  function showHome(App, errMsg) {
    var reqCount = (App.friendRequests && App.friendRequests.incoming) ? App.friendRequests.incoming.length : 0;
    var reqBadge = reqCount > 0
      ? ' <span style="background:#e05656;color:#fff;padding:1px 6px;border-radius:10px;font-size:.66rem;margin-left:3px">+' + reqCount + "</span>"
      : "";

    clearKeys();
    if (window.SoundFX) SoundFX.setCombatState(false, false);

    var classes = (App.ency && App.ency.classes) || [];
    var curCl = classes[App.selectedSkin] || { name: "Recrue", passive: "", bonus: "" };

    var rejoinHtml = "";
    if (App.activeGame && App.activeGame.code) {
      rejoinHtml = '<div class="rejoin-box">' +
        '<span>Partie en cours (Salle <b>' + esc(App.activeGame.code) + "</b> · Vague " + (App.activeGame.wave || 1) + ")</span>" +
        '<button type="button" class="main" id="btnRejoin">Reprendre</button>' +
      "</div>";
    }

    var authHtml = "";
    if (App.user) {
      var u = App.user;
      authHtml = '<div class="auth-box">' +
        '<div class="auth-top">' +
          '<div><b>' + esc(u.username) + "</b> " + rankBadge(App, u.rank, u.elo) + "</div>" +
          '<div class="row" style="width:auto">' +
            '<button type="button" id="btnProfile">Profil</button>' +
            '<button type="button" id="btnFriends">Amis (' + (App.friends ? App.friends.length : 0) + ")" + reqBadge + "</button>" +
            '<button type="button" class="back" id="btnLogout">Déconnexion</button>' +
          "</div>" +
        "</div>" +
        '<div class="auth-stats">' +
          "<span>Parties : <b>" + u.games + "</b></span>" +
          "<span>Victoires : <b>" + u.wins + "</b></span>" +
          "<span>Record Vague : <b>" + u.bestWave + "</b></span>" +
          "<span>Meilleur Temps : <b>" + (u.bestTime ? App.fmt(u.bestTime) : "—") + "</b></span>" +
        "</div>" +
      "</div>";
    } else {
      authHtml = '<div class="auth-box">' +
        '<div class="row">' +
          '<input id="authUser" maxlength="24" placeholder="Pseudo compte">' +
          '<input id="authPass" type="password" maxlength="32" placeholder="Mot de passe">' +
          '<button type="button" id="btnLogin">Connexion</button>' +
          '<button type="button" id="btnRegister">Créer compte</button>' +
        "</div>" +
        '<div id="authErr" class="auth-err"></div>' +
        '<div class="row" style="margin-top:2px">' +
          '<span style="color:var(--muted);font-size:.71rem">Ou jouer en invité :</span>' +
          '<input id="guestNick" maxlength="24" placeholder="Pseudo invité" value="' + esc(App.guestNick) + '">' +
        "</div>" +
      "</div>";
    }

    ov.style.display = "flex";
    ov.innerHTML = '<div class="pn">' +
      '<img src="./logo.png" alt="Castle Unbound" class="home-logo">' +
      "<p>Reconquête du Château Maudit · Coop jusqu’à 6 joueurs · 50 vagues · Boss &amp; Ranked</p>" +
      (errMsg ? '<div class="auth-err">' + esc(errMsg) + "</div>" : "") +
      rejoinHtml +
      authHtml +
      '<div class="skin-bar">' +
        '<img id="homeSkinImg" class="skin-img" src="' + Sprites.getSkinDataUrl(App.selectedSkin, 0) + '" alt="">' +
        '<div class="skin-ctrl">' +
          buildSkinSelect(App, "homeSkinSel", App.selectedSkin, null) +
          '<span id="homeSkinBonus"><b>' + esc(curCl.passive ? curCl.passive + " : " : "") + "</b>" + esc(curCl.bonus) + "</span>" +
        "</div>" +
      "</div>" +
      '<div class="row">' +
        '<button type="button" class="main" id="btnCreate">Créer une salle</button>' +
        '<select id="offlineDiffSel" style="width:auto">' +
          '<option value="easy">Facile</option>' +
          '<option value="medium" selected>Moyen</option>' +
        "</select>" +
        '<button type="button" id="btnOfflineSolo">Solo Hors Ligne</button>' +
      "</div>" +
      '<div class="row">' +
        '<input id="joinCode" maxlength="4" placeholder="CODE" style="width:86px;text-transform:uppercase;text-align:center" value="' + esc(App.urlRoom) + '">' +
        '<button type="button" id="btnJoin">Rejoindre</button>' +
      "</div>" +
      '<div class="row">' +
        '<button type="button" id="btnLb">Classement</button>' +
        '<button type="button" id="btnEncy">Encyclopédie</button>' +
        '<button type="button" id="btnPatch">Notes de patch</button>' +
        '<button type="button" id="btnSettings">Réglages</button>' +
      "</div>" +
    "</div>";

    protectAllInputs(ov);

    var skinSel = document.getElementById("homeSkinSel");
    skinSel.onchange = function () {
      var sk = parseInt(skinSel.value, 10) || 0;
      App.setSkin(sk);
      document.getElementById("homeSkinImg").src = Sprites.getSkinDataUrl(sk, 0);
      var cl = classes[sk] || { passive: "", bonus: "" };
      document.getElementById("homeSkinBonus").innerHTML = "<b>" + esc(cl.passive ? cl.passive + " : " : "") + "</b>" + esc(cl.bonus);
    };

    var guestIn = document.getElementById("guestNick");
    if (guestIn) guestIn.oninput = function () { App.setGuestNick(guestIn.value); };

    var btnRejoin = document.getElementById("btnRejoin");
    if (btnRejoin) {
      btnRejoin.onclick = function () { App.rejoinActiveGame(App.activeGame.code, App.activeGame.rjKey); };
    }

    if (App.user) {
      document.getElementById("btnProfile").onclick = function () { showProfile(App); };
      document.getElementById("btnFriends").onclick = function () {
        App.refreshFriends(function () { showFriends(App); });
      };
      document.getElementById("btnLogout").onclick = function () { App.logout(); };
    } else {
      var doAuth = function (mode) {
        App.authenticate(mode, document.getElementById("authUser").value, document.getElementById("authPass").value, function (err) {
          if (err) document.getElementById("authErr").textContent = err;
          else showHome(App);
        });
      };
      document.getElementById("btnLogin").onclick = function () { doAuth("login"); };
      document.getElementById("btnRegister").onclick = function () { doAuth("register"); };
    }

    document.getElementById("btnCreate").onclick = function () { App.connectAndEnter("create"); };
    document.getElementById("btnOfflineSolo").onclick = function () {
      var diff = document.getElementById("offlineDiffSel").value || "medium";
      App.startOfflineSolo(diff);
    };
    document.getElementById("btnJoin").onclick = function () {
      var c = document.getElementById("joinCode").value.trim().toUpperCase();
      if (c.length === 4) App.connectAndEnter("join", c);
      else toast("Entre un code salle à 4 caractères", "#e05656");
    };
    document.getElementById("btnLb").onclick = function () { showLeaderboard(App, "ranked"); };
    document.getElementById("btnEncy").onclick = function () { showEncyclopedia(App, "classes"); };
    document.getElementById("btnPatch").onclick = function () { showPatchNotes(App); };
    document.getElementById("btnSettings").onclick = function () { showSettings(); };
  }

  function showLobby(App, d) {
    var reqCount = (App.friendRequests && App.friendRequests.incoming) ? App.friendRequests.incoming.length : 0;
    var reqBadge = reqCount > 0
      ? ' <span style="background:#e05656;color:#fff;padding:1px 6px;border-radius:10px;font-size:.66rem;margin-left:3px">+' + reqCount + "</span>"
      : "";

    pauseKey = "";
    setSideHudsVisible(false);
    pk.style.display = "none";
    if (window.SoundFX) SoundFX.setCombatState(false, false);

    var key = d.code + "|" + d.diff + "|" + d.me + "|" + JSON.stringify(d.names) + "|" + JSON.stringify(d.skins) + "|" + JSON.stringify(d.ranks);
    if (key === lobbyKey && ov.style.display === "flex") return;
    lobbyKey = key;

    var isHost = d.me === 0;
    var classes = (App.ency && App.ency.classes) || [];
    var diffs = (App.ency && App.ency.difficulties) || {};
    var diffKeys = ["easy", "medium", "ranked"];

    var diffHtml = '<div class="diff-bar">' + diffKeys.map(function (dk) {
      var df = diffs[dk] || { name: dk, desc: "", col: "#e5a93c" };
      var act = (d.diff || "medium") === dk;
      return '<button type="button" class="diff-btn' + (act ? " act" : "") + '" data-diff="' + dk + '" style="--dcol:' + df.col + '"' + (!isHost ? " disabled" : "") + ">" +
        "<b>" + esc(df.name) + "</b>" +
        "<small>" + esc(df.desc || "") + "</small>" +
      "</button>";
    }).join("") + "</div>";

    var mySkin = d.skins[d.me] || 0;
    var takenMap = {};
    for (var j = 0; j < d.skins.length; j++) {
      if (j !== d.me) takenMap[d.skins[j]] = App.pName(j);
    }

    var slotsHtml = '<div class="slots">';
    for (var s = 0; s < 6; s++) {
      if (s < d.n) {
        var sk = d.skins[s] || 0;
        var cl = classes[sk] || { name: "" };
        slotsHtml += '<div class="slot on" style="background:' + Sprites.CO[s % 6] + '">' +
          '<img src="' + Sprites.getSkinDataUrl(sk, s) + '" alt="">' +
          '<div class="slot-txt">' + esc(App.pName(s)) + (s === 0 ? " ★" : "") + "<small>" + esc(cl.name) + "</small></div>" +
        "</div>";
      } else {
        slotsHtml += '<div class="slot">Emplacement ' + (s + 1) + " — Libre</div>";
      }
    }
    slotsHtml += "</div>";

    var curCl = classes[mySkin] || { passive: "", bonus: "" };
    ov.style.display = "flex";
    ov.innerHTML = '<div class="pn wide">' +
      "<h2>Salon · Code " + esc(d.code) + "</h2>" +
      "<p>Partage ce code ou le lien d’invitation · L’hôte (★) choisit la difficulté et lance la partie</p>" +
      diffHtml +
      '<div class="skin-bar">' +
        '<img class="skin-img" src="' + Sprites.getSkinDataUrl(mySkin, d.me) + '" alt="">' +
        '<div class="skin-ctrl">' +
          buildSkinSelect(App, "lobSkinSel", mySkin, takenMap) +
          "<span><b>" + esc(curCl.passive ? curCl.passive + " : " : "") + "</b>" + esc(curCl.bonus) + "</span>" +
        "</div>" +
      "</div>" +
      slotsHtml +
      '<div class="chat-box">' +
        '<div class="chat-log lobby-log">' + formatChatLines(App) + "</div>" +
        '<form class="chat-form" id="lobbyChatForm">' +
          '<input id="lobbyChatIn" type="text" autocomplete="off" spellcheck="false" maxlength="140" placeholder="Écrire un message dans le salon…">' +
          '<button type="submit">Envoyer</button>' +
        "</form>" +
      "</div>" +
      '<div class="row">' +
        (isHost
          ? '<button type="button" class="main" id="btnStart">Lancer la partie (' + d.n + "/6)</button>"
          : '<button type="button" disabled>En attente de l’hôte…</button>') +
        '<button type="button" id="btnCopyLink">Copier le lien</button>' +
        (App.user ? '<button type="button" id="btnLobFriends">Amis (' + (App.friends ? App.friends.length : 0) + ")" + reqBadge + "</button>" : "") +
        '<button type="button" id="btnLobSettings">Réglages</button>' +
        '<button type="button" class="back" id="btnLeave">Quitter</button>' +
      "</div>" +
    "</div>";

    protectAllInputs(ov);
    renderChat(App);

    var dBtns = ov.querySelectorAll(".diff-btn");
    for (var i = 0; i < dBtns.length; i++) {
      dBtns[i].onclick = function () { App.send({ t: "diff", diff: this.getAttribute("data-diff") }); };
    }

    document.getElementById("lobSkinSel").onchange = function () {
      var sk = parseInt(this.value, 10) || 0;
      App.setSkin(sk);
      App.send({ t: "skin", sk: sk });
    };

    document.getElementById("lobbyChatForm").onsubmit = function (e) {
      e.preventDefault();
      var inp = document.getElementById("lobbyChatIn");
      if (inp.value.trim()) {
        App.send({ t: "chat", m: inp.value.trim() });
        inp.value = "";
      }
    };

    var btnStart = document.getElementById("btnStart");
    if (btnStart) btnStart.onclick = function () { App.send({ t: "start" }); };

    document.getElementById("btnCopyLink").onclick = function () {
      var url = location.origin + location.pathname + "?room=" + d.code;
      if (navigator.clipboard) navigator.clipboard.writeText(url).catch(function () {});
      toast("Lien copié : " + url, "#59b878");
    };

    var btnLobFriends = document.getElementById("btnLobFriends");
    if (btnLobFriends) {
      btnLobFriends.onclick = function () { App.refreshFriends(function () { showFriends(App); }); };
    }

    document.getElementById("btnLobSettings").onclick = function () { showSettings(); };
    document.getElementById("btnLeave").onclick = function () { App.leaveRoom(); };
  }

  function renderLeftHud(App, d) {
    var themes = (App.ency && App.ency.themes) || [];
    var ranks = (App.ency && App.ency.ranks) || [];
    var classes = (App.ency && App.ency.classes) || [];
    var upgrades = (App.ency && App.ency.upgrades) || [];
    var combos = (App.ency && App.ency.combos) || [];
    var supers = (App.ency && App.ency.super_combos) || [];
    var diffs = (App.ency && App.ency.difficulties) || {};

    var curTheme = themes[d.th || 0] || { name: "Arène de Braises", accent: "#e5a93c" };
    var curDiff = diffs[d.diff || "medium"] || { name: "Medium", col: "#e5a93c" };
    var curRk = App.isOffline ? { name: "Hors ligne" } : (ranks[d.myRank || 0] || { name: "Non classé" });
    var invData = extractInventory(d);

    var sqSig = d.p.map(function (p) {
      return Math.ceil(p[2]) + "/" + p[3] + "_" + p[4] + "_" + p[16] + "_" + (p[19] || 0) + "_" + Math.ceil(p[9] || 0) + "_" + (p[24] || 0);
    }).join(";");
    var key = Math.floor(d.tm) + "|" + d.th + "|" + d.k + "|" + (d.rr || 0) + "|" + d.flk + "|" + sqSig + "|" + JSON.stringify(d.inv) + "|" + JSON.stringify(d.cmb) + "|" + JSON.stringify(d.sup);
    if (key === leftKey) return;
    leftKey = key;

    var infoHtml = '<div class="hud-sec">' +
      '<div class="hud-title"><span>Salle ' + esc(d.code) + ' · <span style="color:' + curDiff.col + '">' + esc(curDiff.name) + '</span></span><span>' + esc(curRk.name) + "</span></div>" +
      '<div class="map-pill" style="border-color:' + curTheme.accent + ';color:' + curTheme.accent + '"><span>' + esc(curTheme.wing || curTheme.name) + '</span><small style="color:var(--muted)">Boss : ' + esc(curTheme.boss || "") + "</small></div>" +
        (curTheme.lore ? '<div style="font-size:.63rem;color:var(--muted);line-height:1.25">' + esc(curTheme.lore) + "</div>" : "") +
      '<div style="display:flex;justify-content:space-between;font-size:.72rem">' +
        '<span>Chrono : <b style="color:#ffd166">' + App.fmt(d.tm) + "</b></span>" +
        '<span>Kills : <b>' + d.k + '</b> · Relances : <b style="color:var(--gold)">' + (d.rr || 0) + "</b></span>" +
      "</div>" +
    "</div>";

    var squadHtml = '<div class="hud-sec"><div class="hud-title"><span>Escouade (' + d.n + "/6)</span><span>" + (d.flk ? "Lien ×2" : "") + "</span></div>";
    d.p.forEach(function (p, i) {
      var isMe = i === d.me;
      var down = p[4];
      var isDc = p[24] === 1;
      var hpPct = Math.max(0, Math.min(100, (p[2] / p[3]) * 100));
      var cl = classes[p[16] || 0] || { name: "" };
      var barCol = down ? "#5c5349" : Sprites.CO[i % 6];
      var stateTxt = isDc ? "DÉCO" : (down ? "À TERRE" : Math.ceil(p[2]) + "/" + p[3]);
      squadHtml += '<div class="sq-card' + (isMe ? " me" : "") + (down ? " down" : "") + (isDc ? " dc" : "") + '">' +
        '<div class="sq-top"><div class="sq-who"><img src="' + Sprites.getSkinDataUrl(p[16] || 0, i) + '" alt=""><b>' + esc(App.pName(i)) + "</b></div>" +
        '<span style="font-weight:800;font-size:.68rem">' + stateTxt + "</span></div>" +
        '<div class="sq-bar"><div class="sq-fill" style="width:' + hpPct + "%;background:" + barCol + '"></div></div>' +
        '<div class="sq-sub"><span>' + esc(cl.name) + '</span><span>Kills : <b style="color:var(--text)">' + (p[19] || 0) + "</b></span></div>" +
      "</div>";
    });
    squadHtml += "</div>";

    var me = d.p[d.me];
    var mySk = me ? (me[16] || 0) : App.selectedSkin;
    var myCl = classes[mySk] || { name: "Recrue", bonus: "" };

    var pillStyle = "display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:4px;font-size:.68rem;line-height:1.2;background:rgba(255,255,255,.07);border:1px solid rgba(229,169,60,.32);color:#f0e6d6;";
    var supStyle = "display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:4px;font-size:.68rem;font-weight:700;background:rgba(217,78,78,.22);border:1px solid #d94e4e;color:#ffd166;";
    var cmbStyle = "display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:4px;font-size:.68rem;font-weight:700;background:rgba(229,169,60,.2);border:1px solid #e5a93c;color:#ffd166;";

    var invHtml = '<div class="hud-sec"><div class="hud-title"><span>Inventaire bonus (' + invData.total + ')</span><span>' + esc(myCl.name) + "</span></div>" +
      '<div class="inv-wrap" style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;max-height:none;overflow:visible">' +
      '<div class="inv-lbl" style="width:100%;display:flex;align-items:center;gap:5px;margin-bottom:2px"><img style="width:16px;height:16px" src="' + Sprites.getSkinDataUrl(mySk, d.me) + '" alt=""><span>' + esc(myCl.bonus) + "</span></div>" +
      (invData.items.length === 0 && !(d.cmb && d.cmb.length) && !(d.sup && d.sup.length)
        ? '<span style="font-size:.67rem;color:var(--muted)">Aucun bonus choisi</span>'
        : "");

    (d.sup || []).forEach(function (it) {
      var sp = supers[it.id] || supers.find(function (x) { return x && x.id === it.id; });
      if (sp) invHtml += '<span class="inv-sup" style="' + supStyle + '">✦ ' + esc(sp.name) + "</span>";
    });
    (d.cmb || []).forEach(function (it) {
      var cb = combos[it.id] || combos.find(function (x) { return x && x.id === it.id; });
      if (cb) invHtml += '<span class="inv-cmb" style="' + cmbStyle + '">★ ' + esc(cb.name) + " N." + it.lvl + "</span>";
    });
    invData.items.forEach(function (it) {
      var up = upgrades[it.idx] || upgrades.find(function (x) { return x && x.id === it.idx; });
      var label = up ? (up.short || up.name || ("Bonus #" + (it.idx + 1))) : ("Bonus #" + (it.idx + 1));
      var imgSrc = Sprites.UP_IMGS && Sprites.UP_IMGS[it.idx];
      var icon = imgSrc ? '<img style="width:13px;height:13px;object-fit:contain" src="' + imgSrc + '" alt="">' : "";
      invHtml += '<span class="inv-item" style="' + pillStyle + '">' + icon + "<span>" + esc(label) + '</span><b style="color:#e5a93c">×' + it.cnt + "</b></span>";
    });
    invHtml += "</div></div>";

    var dashCd = me ? Math.ceil(me[9] || 0) : 0;
    var actHtml = '<div class="hud-sec"><div class="hud-actions">' +
      '<button type="button" data-act="tab">Stats [Tab]</button>' +
      '<button type="button" data-act="pause">Pause</button>' +
      '<button type="button" data-act="settings">Réglages</button>' +
      '<button type="button" data-act="dash">' + (dashCd > 0 ? "Dash (" + dashCd + "s)" : "Esquive") + "</button>" +
    "</div></div>";

    leftHud.innerHTML = infoHtml + squadHtml + invHtml + actHtml;
    var secs = leftHud.querySelectorAll(".hud-sec");
    for (var s = 0; s < secs.length; s++) secs[s].style.flexShrink = "0";

    var btns = leftHud.querySelectorAll("button[data-act]");
    for (var b = 0; b < btns.length; b++) {
      btns[b].onclick = function () {
        var act = this.getAttribute("data-act");
        if (act === "tab") { App.tabHeld = !App.tabHeld; updateTabModal(App); }
        else if (act === "pause") App.send({ t: "pause" });
        else if (act === "settings") showSettings();
        else if (act === "dash") App.send({ t: "dash" });
      };
    }
  }

  function renderRightHud(d) {
    var st = d.stMe;
    if (!st) return;
    ensureRightHudContainers();

    var key = JSON.stringify(st);
    if (key === rightKey) return;
    rightKey = key;

    function row(lbl, val, isBoosted, isGold) {
      var cls = isGold ? "gold-val" : (isBoosted ? "boosted" : "");
      return "<tr><td>" + lbl + '</td><td class="' + cls + '">' + val + "</td></tr>";
    }

    var dmg = Number(st.dmg) || 1;
    var rate = Number(st.rate) || 0;
    var critMult = Number(st.critMult) || 2.2;
    var regen = Number(st.regen) || 0;
    var lifesteal = Number(st.lifesteal) || 0;

    var offRows =
      row("Dégâts", "×" + dmg.toFixed(2), dmg > 1.01, dmg >= 2.0) +
      row("Cadence de tir", rate.toFixed(1) + " /s", rate > 2.0, false) +
      row("Projectiles / salve", st.multi, st.multi > 1, st.multi >= 4) +
      row("Perforation", "+" + st.pierce, st.pierce > 0, false) +
      row("Ricochets", "+" + st.bounce, st.bounce > 0, false) +
      row("Chance critique", st.crit + " %", st.crit > 0, st.crit >= 40) +
      row("Dégâts critiques", "×" + critMult.toFixed(1), critMult > 2.2, false) +
      row("Vitesse projectiles", st.projSpd + " %", st.projSpd > 100, false) +
      row("Onde de choc", st.nova > 0 ? ("Niv." + st.nova + " (/" + st.novaEvery + " tirs)") : "Inactive", st.nova > 0, st.nova > 0) +
      row("Déflagration", st.corpseExp > 0 ? (st.corpseExp + " % dég.") : "Inactive", st.corpseExp > 0, false) +
      row("Drones autonomes", st.drone, st.drone > 0, st.drone > 0);

    var defRows =
      row("Points de vie", st.hp + " / " + st.maxHp, st.maxHp > 100, false) +
      row("Armure (réduction)", st.armor + " %", st.armor > 0, st.armor >= 25) +
      row("Régénération", "+" + regen.toFixed(1) + " PV/s", regen > 0, false) +
      row("Vol de vie", lifesteal.toFixed(1) + " %", lifesteal > 0, false) +
      row("Vitesse déplacement", st.speed + " %", st.speed > 100, false);

    var utilRows =
      row("Lames orbitales", st.orb + " (" + st.orbSpd + " %)", st.orb > 0, st.orb >= 4) +
      row("Ralentissement givre", st.frostSlow > 0 ? ("-" + st.frostSlow + " %") : "Inactif", st.frostSlow > 0, false) +
      row("Portée aimant", st.magnet + " px", st.magnet > 85, false) +
      row("Gain d’expérience", st.xpMult + " %", st.xpMult > 100, false);

    rightStatsBox.innerHTML =
      '<div class="hud-sec"><div class="hud-title"><span>Stats Offensives</span><span>En direct</span></div><table class="stat-tbl"><tbody>' + offRows + "</tbody></table></div>" +
      '<div class="hud-sec"><div class="hud-title"><span>Stats Défensives</span><span></span></div><table class="stat-tbl"><tbody>' + defRows + "</tbody></table></div>" +
      '<div class="hud-sec"><div class="hud-title"><span>Contrôle &amp; Utilitaire</span><span></span></div><table class="stat-tbl"><tbody>' + utilRows + "</tbody></table></div>";
  }

  function renderPickCards(App, d) {
    if (!d.ch || !d.ch.length) {
      pk.style.display = "none";
      pickKey = "";
      return;
    }
    var rarities = (App.ency && App.ency.rarities) || [];
    var me = d.p[d.me];
    var key = d.pt + "|" + (d.rr || 0) + "|" + (me ? me[7] : 0) + "|" + JSON.stringify(d.ch);
    if (key === pickKey) return;
    pickKey = key;

    var timerClass = (d.pt || 15) <= 5 ? "pk-timer urgent" : "pk-timer";
    var cardsHtml = d.ch.map(function (c, slot) {
      var uIdx = c[0], uTitle = c[1], uDesc = c[2], hint = c[3], rarIdx = c[4] || 0;
      var rar = rarities[rarIdx] || { name: "Commun", col: "#b8aea0" };
      var tagHtml = "";
      if (hint && hint.txt && (hint.type === "fuse" || hint.type === "sup")) {
        var isSup = hint.type === "sup";
        var tagStyle = isSup
          ? "background:rgba(224,86,86,.24);border:1px solid #e05656;color:#ff6b6b;"
          : "background:rgba(229,169,60,.22);border:1px solid #e5a93c;color:#ffd166;";
        tagHtml = '<div class="cmbTag fuse" style="' + tagStyle + '">' + esc(hint.txt) + "</div>";
      }
      return '<button type="button" data-slot="' + slot + '" style="--rar-col:' + rar.col + '">' +
        "<i>[" + (slot + 1) + "]</i>" +
        '<span class="rar-pill">' + esc(rar.name) + "</span>" +
        '<div class="pk-top">' +
          '<img class="pk-ico" src="' + (Sprites.UP_IMGS[uIdx] || "") + '" alt="">' +
          "<b>" + esc(uTitle) + "</b>" +
        "</div>" +
        "<small>" + esc(uDesc) + "</small>" +
        tagHtml +
      "</button>";
    }).join("");

    pk.style.display = "flex";
    pk.innerHTML = '<div class="' + timerClass + '">Sélection automatique dans ' + (d.pt || 15) + " s</div>" +
      '<div class="pk-cards">' + cardsHtml + "</div>" +
      '<div class="pk-actions">' +
        '<span class="pend-pill">Améliorations en attente : ' + (me ? me[7] : 1) + "</span>" +
        '<button type="button" class="reroll-btn" id="btnReroll"' + ((d.rr || 0) <= 0 ? " disabled" : "") + ">Relancer (" + (d.rr || 0) + ") [R]</button>" +
      "</div>";

    var cBtns = pk.querySelectorAll(".pk-cards button");
    for (var i = 0; i < cBtns.length; i++) {
      cBtns[i].onclick = function () { App.send({ t: "pick", k: parseInt(this.getAttribute("data-slot"), 10) }); };
    }
    var btnReroll = document.getElementById("btnReroll");
    if (btnReroll) btnReroll.onclick = function () { App.send({ t: "reroll" }); };
  }

  function showEndScreen(App, d) {
    pauseKey = "";
    lobbyKey = "";
    setSideHudsVisible(false);
    pk.style.display = "none";
    if (window.SoundFX) SoundFX.setCombatState(false, false);

    var key = d.st + "|" + d.wv + "|" + d.tm + "|" + d.me + "|" + JSON.stringify(d.stats);
    if (key === endKey && ov.style.display === "flex") return;
    endKey = key;

    var isWin = d.st === "win";
    var isHost = d.me === 0;
    var classes = (App.ency && App.ency.classes) || [];
    var combos = (App.ency && App.ency.combos) || [];
    var supers = (App.ency && App.ency.super_combos) || [];
    var meStat = (d.stats || [])[d.me] || {};

    var eloBanner = "";
    if (!App.isOffline && d.diff === "ranked") {
      var delta = meStat.eloDelta || 0;
      var sign = delta >= 0 ? "+" : "";
      eloBanner = '<div class="promo-box' + (delta < 0 ? " miss" : "") + '">' +
        "Classé : " + rankBadge(App, meStat.rank, meStat.elo) + " (" + sign + delta + " Elo)" +
      "</div>";
    }

    var rowsHtml = (d.stats || []).map(function (st) {
      var tags = "";
      (st.sup || []).forEach(function (s) {
        if (supers[s.id]) tags += '<span class="b-tag s">✦ ' + esc(supers[s.id].name) + "</span>";
      });
      (st.cmb || []).forEach(function (c) {
        if (combos[c.id]) tags += '<span class="b-tag c">' + esc(combos[c.id].name) + " N." + c.lvl + "</span>";
      });
      return '<tr class="' + (st.i === d.me ? "me-row" : "") + '">' +
        '<td><img class="p-ava" src="' + Sprites.getSkinDataUrl(st.skin, st.i) + '" alt=""><b>' + esc(st.name) + "</b></td>" +
        "<td>" + esc((classes[st.skin] || {}).name || "") + "</td>" +
        "<td>" + st.kills + "</td>" +
        "<td>" + st.dmg + "</td>" +
        "<td>" + st.rev + "</td>" +
        "<td>" + (tags || "—") + "</td>" +
      "</tr>";
    }).join("");

    ov.style.display = "flex";
    ov.innerHTML = '<div class="pn wide">' +
      '<h2 style="color:' + (isWin ? "var(--green)" : "var(--crimson)") + '">' + (isWin ? "Victoire — 50 Vagues !" : "Escouade Éliminée") + "</h2>" +
      eloBanner +
      '<div class="stats">' +
        "<div><b>" + d.wv + " / " + (d.mw || 50) + "</b><small>VAGUE ATTEINTE</small></div>" +
        "<div><b>" + App.fmt(d.tm) + "</b><small>DURÉE</small></div>" +
        "<div><b>" + d.k + "</b><small>ENNEMIS VAINCUS</small></div>" +
      "</div>" +
      '<div class="tbl-wrap"><table class="stbl">' +
        "<thead><tr><th>Survivant</th><th>Classe</th><th>Kills</th><th>Dégâts</th><th>Réa.</th><th>Combos</th></tr></thead>" +
        "<tbody>" + rowsHtml + "</tbody>" +
      "</table></div>" +
      '<div class="row">' +
        (isHost
          ? '<button type="button" class="main" id="btnRestart">Rejouer</button>'
          : '<button type="button" disabled>En attente de l’hôte…</button>') +
        '<button type="button" id="btnEndLb">Classement</button>' +
        '<button type="button" class="back" id="btnEndLeave">Accueil</button>' +
      "</div>" +
    "</div>";

    var btnRestart = document.getElementById("btnRestart");
    if (btnRestart) btnRestart.onclick = function () { App.send({ t: "restart" }); };
    document.getElementById("btnEndLb").onclick = function () { showLeaderboard(App, "ranked"); };
    document.getElementById("btnEndLeave").onclick = function () { App.leaveRoom(); };
  }

  function updateFromState(App, d) {
    if (d.st === "lobby") { showLobby(App, d); return; }
    if (d.st === "win" || d.st === "over") { showEndScreen(App, d); return; }

    lobbyKey = "";
    endKey = "";

    if (window.SoundFX) SoundFX.setCombatState(true, Boolean(d.bn));
    setSideHudsVisible(true);

    if (d.mpz) {
      var nextPauseKey = "1|" + (d.pby !== undefined ? d.pby : -1);
      if (nextPauseKey !== pauseKey || ov.style.display !== "flex") {
        pauseKey = nextPauseKey;
        var pauserName = (d.pby !== undefined && d.pby >= 0) ? App.pName(d.pby) : "l’escouade";
        ov.style.display = "flex";
        ov.innerHTML = '<div class="pn">' +
          "<h2>Jeu en Pause</h2>" +
          "<p>Mis en pause par <b>" + esc(pauserName) + "</b></p>" +
          '<div class="row">' +
            '<button type="button" class="main" id="btnResume">Reprendre</button>' +
            '<button type="button" id="btnPauseEncy">Encyclopédie</button>' +
            '<button type="button" id="btnPauseSet">Réglages</button>' +
            '<button type="button" class="back" id="btnPauseLeave">Quitter</button>' +
          "</div>" +
        "</div>";
        document.getElementById("btnResume").onclick = function () { App.send({ t: "pause" }); };
        document.getElementById("btnPauseEncy").onclick = function () { showEncyclopedia(App, "classes"); };
        document.getElementById("btnPauseSet").onclick = function () { showSettings(); };
        document.getElementById("btnPauseLeave").onclick = function () { App.leaveRoom(); };
      }
    } else {
      pauseKey = "";
      ov.style.display = "none";
      if (ov.innerHTML !== "") ov.innerHTML = "";
    }

    renderLeftHud(App, d);
    renderRightHud(d);
    renderPickCards(App, d);
    if (App.tabHeld) updateTabModal(App);
  }

  function updateTabModal(App) {
    var d = App.S;
    if (!App.tabHeld || !d || d.st !== "play") {
      tabModal.style.display = "none";
      return;
    }
    var classes = (App.ency && App.ency.classes) || [];
    var rows = (d.stats || []).map(function (st) {
      return '<tr class="' + (st.i === d.me ? "me-row" : "") + '">' +
        '<td><img class="p-ava" src="' + Sprites.getSkinDataUrl(st.skin, st.i) + '" alt=""><b>' + esc(st.name) + "</b></td>" +
        "<td>" + esc((classes[st.skin] || {}).name || "") + "</td>" +
        "<td>" + st.kills + "</td>" +
        "<td>" + st.dmg + "</td>" +
        "<td>" + st.taken + "</td>" +
        "<td>" + st.rev + "</td>" +
        "<td>" + st.gems + "</td>" +
      "</tr>";
    }).join("");

    tabModal.style.display = "flex";
    tabModal.innerHTML = '<div class="tab-box">' +
      '<div class="modal-head"><h3>Tableau des Scores · Vague ' + d.wv + '</h3><span style="color:var(--muted);font-size:.75rem">' + App.fmt(d.tm) + "</span></div>" +
      '<div class="tbl-wrap"><table class="stbl">' +
        "<thead><tr><th>Joueur</th><th>Classe</th><th>Kills</th><th>Dégâts</th><th>Subis</th><th>Réa.</th><th>Gemmes</th></tr></thead>" +
        "<tbody>" + rows + "</tbody>" +
      "</table></div>" +
    "</div>";
  }

  function showSettings() {
    var s = window.SoundFX ? SoundFX.settings : { masterVol: 0.65, sfxVol: 0.8, musicVol: 0.3, shake: true, keys: {} };
    var bindList = [
      ["up", "Haut"], ["down", "Bas"], ["left", "Gauche"], ["right", "Droite"],
      ["dash", "Esquive (Dash)"], ["pause", "Pause"], ["reroll", "Relancer cartes"], ["tab", "Tableau scores"]
    ];
    var keysHtml = bindList.map(function (b) {
      var act = listeningAction === b[0];
      return '<div class="set-item"><span>' + b[1] + "</span>" +
        '<button type="button" class="key-btn' + (act ? " listening" : "") + '" data-bind="' + b[0] + '">' +
          (act ? "Appuie…" : formatKeyLabel(s.keys[b[0]])) +
        "</button></div>";
    }).join("");

    subModal.style.display = "flex";
    subModal.innerHTML = '<div class="modal-box">' +
      '<div class="modal-head"><h3>Réglages</h3><button type="button" class="back" id="mClose">Fermer</button></div>' +
      '<div class="set-grid">' +
        '<div class="set-item"><span>Volume général (<b id="vMaster">' + Math.round(s.masterVol * 100) + '%</b>)</span><input type="range" id="rMaster" min="0" max="100" value="' + Math.round(s.masterVol * 100) + '"></div>' +
        '<div class="set-item"><span>Effets sonores (<b id="vSfx">' + Math.round(s.sfxVol * 100) + '%</b>)</span><input type="range" id="rSfx" min="0" max="100" value="' + Math.round(s.sfxVol * 100) + '"></div>' +
        '<div class="set-item"><span>Musique (<b id="vMusic">' + Math.round(s.musicVol * 100) + '%</b>)</span><input type="range" id="rMusic" min="0" max="100" value="' + Math.round(s.musicVol * 100) + '"></div>' +
        '<div class="set-item"><span>Secousses écran</span><input type="checkbox" id="cShake"' + (s.shake ? " checked" : "") + "></div>" +
      "</div>" +
      '<div class="hud-title" style="margin-top:4px"><span>Raccourcis clavier</span><button type="button" id="btnResetKeys" style="padding:2px 8px;font-size:.66rem">Réinitialiser</button></div>' +
      '<div class="set-grid">' + keysHtml + "</div>" +
    "</div>";

    document.getElementById("mClose").onclick = closeModals;
    document.getElementById("rMaster").oninput = function () { s.masterVol = this.value / 100; document.getElementById("vMaster").textContent = this.value + "%"; if (window.SoundFX) SoundFX.saveSettings(); };
    document.getElementById("rSfx").oninput = function () { s.sfxVol = this.value / 100; document.getElementById("vSfx").textContent = this.value + "%"; if (window.SoundFX) SoundFX.saveSettings(); };
    document.getElementById("rMusic").oninput = function () { s.musicVol = this.value / 100; document.getElementById("vMusic").textContent = this.value + "%"; if (window.SoundFX) SoundFX.saveSettings(); };
    document.getElementById("cShake").onchange = function () { s.shake = this.checked; if (window.SoundFX) SoundFX.saveSettings(); };
    document.getElementById("btnResetKeys").onclick = function () { if (window.SoundFX) SoundFX.resetKeys(); showSettings(); };

    var kBtns = subModal.querySelectorAll(".key-btn");
    for (var i = 0; i < kBtns.length; i++) {
      kBtns[i].onclick = function () { listeningAction = this.getAttribute("data-bind"); showSettings(); };
    }
  }

  function showFriends(App, msgErr, msgOk) {
    var friends = App.friends || [];
    var reqs = App.friendRequests || { incoming: [], outgoing: [] };
    var incoming = reqs.incoming || [];
    var outgoing = reqs.outgoing || [];

    var incomingHtml = !incoming.length ? "" : (
      '<div class="hud-title" style="margin-top:6px"><span>Demandes reçues (' + incoming.length + ")</span></div>" +
      incoming.map(function (u) {
        return '<div class="friend-row" style="border-color:rgba(89,184,120,.45)">' +
          '<div class="friend-info">' +
            '<img class="p-ava" src="' + Sprites.getSkinDataUrl(u.skin || 0, 0) + '" alt="">' +
            '<div><b>' + esc(u.username) + "</b> " + rankBadge(App, u.rank, u.elo) +
            '<div style="font-size:.67rem;color:#59b878">Souhaite t’ajouter en ami</div></div>' +
          "</div>" +
          '<div class="friend-acts">' +
            '<button type="button" class="main" data-acc="' + u.id + '">Accepter</button>' +
            '<button type="button" class="back" data-dec="' + u.id + '">Refuser</button>' +
          "</div>" +
        "</div>";
      }).join("")
    );

    var outgoingHtml = !outgoing.length ? "" : (
      '<div class="hud-title" style="margin-top:6px"><span>Demandes envoyées (' + outgoing.length + ")</span></div>" +
      outgoing.map(function (u) {
        return '<div class="friend-row">' +
          '<div class="friend-info">' +
            '<img class="p-ava" src="' + Sprites.getSkinDataUrl(u.skin || 0, 0) + '" alt="">' +
            '<div><b>' + esc(u.username) + "</b> " + rankBadge(App, u.rank, u.elo) +
            '<div style="font-size:.67rem;color:var(--muted)">En attente de réponse…</div></div>' +
          "</div>" +
          '<div class="friend-acts">' +
            '<button type="button" class="back" data-dec="' + u.id + '">Annuler</button>' +
          "</div>" +
        "</div>";
      }).join("")
    );

    var listHtml = !friends.length
      ? '<p style="text-align:center;padding:12px">Aucun ami ajouté pour l’instant.</p>'
      : friends.map(function (f) {
          var statusTxt = "Hors ligne";
          if (f.online) {
            if (f.roomState === "lobby") statusTxt = "Dans le salon " + f.roomCode;
            else if (f.roomState === "play") statusTxt = "En partie (Salle " + f.roomCode + ")";
            else statusTxt = "En ligne (Accueil)";
          }
          return '<div class="friend-row">' +
            '<div class="friend-info">' +
              '<span class="friend-dot' + (f.online ? " on" : "") + '"></span>' +
              '<img class="p-ava" src="' + Sprites.getSkinDataUrl(f.skin || 0, 0) + '" alt="">' +
              '<div><b>' + esc(f.username) + "</b> " + rankBadge(App, f.rank, f.elo) +
              '<div style="font-size:.67rem;color:var(--muted)">' + esc(statusTxt) + "</div></div>" +
            "</div>" +
            '<div class="friend-acts">' +
              (f.canJoin ? '<button type="button" class="main" data-join="' + esc(f.roomCode) + '">Rejoindre</button>' : "") +
              '<button type="button" class="back" data-del="' + f.id + '">Retirer</button>' +
            "</div>" +
          "</div>";
        }).join("");

    subModal.style.display = "flex";
    subModal.innerHTML = '<div class="modal-box">' +
      '<div class="modal-head"><h3>Amis (' + friends.length + ')</h3><button type="button" class="back" id="mClose">Fermer</button></div>' +
      '<form class="row" id="addFriendForm">' +
        '<input id="friendNameIn" maxlength="24" placeholder="Pseudo du joueur à inviter…">' +
        '<button type="submit" class="main">Envoyer demande</button>' +
      "</form>" +
      (msgErr ? '<div class="auth-err">' + esc(msgErr) + "</div>" : "") +
      (msgOk ? '<div style="color:#59b878;font-size:.74rem;font-weight:700;text-align:center">' + esc(msgOk) + "</div>" : "") +
      incomingHtml +
      outgoingHtml +
      '<div class="hud-title" style="margin-top:6px"><span>Liste d’Amis (' + friends.length + ")</span></div>" +
      '<div style="display:flex;flex-direction:column;gap:6px">' + listHtml + "</div>" +
    "</div>";

    protectAllInputs(subModal);
    document.getElementById("mClose").onclick = closeModals;

    document.getElementById("addFriendForm").onsubmit = function (e) {
      e.preventDefault();
      var val = document.getElementById("friendNameIn").value.trim();
      if (!val) return;
      App.addFriend(val, function (err, info) {
        showFriends(App, err, info);
        if (!err && !App.S) showHome(App);
      });
    };

    var accBtns = subModal.querySelectorAll("button[data-acc]");
    for (var a = 0; a < accBtns.length; a++) {
      accBtns[a].onclick = function () {
        App.acceptFriend(parseInt(this.getAttribute("data-acc"), 10), function (err) {
          showFriends(App, err, err ? null : "Demande d'ami acceptée !");
          if (!App.S) showHome(App);
        });
      };
    }

    var decBtns = subModal.querySelectorAll("button[data-dec]");
    for (var d = 0; d < decBtns.length; d++) {
      decBtns[d].onclick = function () {
        App.declineFriend(parseInt(this.getAttribute("data-dec"), 10), function (err) {
          showFriends(App, err);
          if (!App.S) showHome(App);
        });
      };
    }

    var jBtns = subModal.querySelectorAll("button[data-join]");
    for (var i = 0; i < jBtns.length; i++) {
      jBtns[i].onclick = function () {
        var code = this.getAttribute("data-join");
        closeModals();
        App.connectAndEnter("join", code);
      };
    }

    var dBtns = subModal.querySelectorAll("button[data-del]");
    for (var j = 0; j < dBtns.length; j++) {
      dBtns[j].onclick = function () {
        App.removeFriend(parseInt(this.getAttribute("data-del"), 10), function () {
          showFriends(App);
          if (!App.S) showHome(App);
        });
      };
    }
  }

  function showLeaderboard(App, tab) {
    var activeTab = tab || "ranked";
    var tabs = [
      ["ranked", "Classé (+1000 Elo)"], ["1", "Solo (1J)"], ["2", "Duo (2J)"],
      ["3", "Trio (3J)"], ["4", "Escouade 4J"], ["5", "Escouade 5J"], ["6", "Escouade 6J"]
    ];
    var tabsHtml = '<div class="tabs-bar">' + tabs.map(function (t) {
      return '<button type="button" data-tab="' + t[0] + '" class="' + (activeTab === t[0] ? "act" : "") + '">' + t[1] + "</button>";
    }).join("") + "</div>";

    var bodyHtml = "";
    if (activeTab === "ranked") {
      var list = (App.lb && App.lb.ranked) || [];
      bodyHtml = !list.length
        ? '<p style="padding:12px;text-align:center">Aucun joueur n’a encore atteint les 1 000 Elo en mode Ranked.</p>'
        : '<div class="tbl-wrap"><table class="stbl">' +
            "<thead><tr><th>#</th><th>Joueur</th><th>Rang</th><th>Elo</th><th>Victoires</th><th>Record Temps</th></tr></thead><tbody>" +
            list.map(function (r, idx) {
              return "<tr>" +
                '<td class="' + (idx < 3 ? "top" : "") + '">#' + (idx + 1) + "</td>" +
                '<td><img class="p-ava" src="' + Sprites.getSkinDataUrl(r.skin || 0, idx) + '" alt=""><b>' + esc(r.username) + "</b></td>" +
                "<td>" + rankBadge(App, r.rank, 0) + "</td>" +
                '<td class="top">' + r.elo + "</td>" +
                "<td>" + (r.wins || 0) + "</td>" +
                "<td>" + (r.bestTime ? App.fmt(r.bestTime) : "—") + "</td>" +
              "</tr>";
            }).join("") +
          "</tbody></table></div>";
    } else {
      var runs = (App.lb && App.lb[activeTab]) || [];
      bodyHtml = !runs.length
        ? '<p style="padding:12px;text-align:center">Aucun temps enregistré pour cette taille d’escouade.</p>'
        : '<div class="tbl-wrap"><table class="stbl">' +
            "<thead><tr><th>#</th><th>Temps</th><th>Difficulté</th><th>Survivants</th><th>Date</th></tr></thead><tbody>" +
            runs.map(function (r, idx) {
              var pls = (r.pl || []).map(function (p, pi) {
                return '<img class="p-ava" src="' + Sprites.getSkinDataUrl(p.skin || 0, pi) + '" alt="">' + esc(p.name);
              }).join(" · ");
              return "<tr>" +
                '<td class="' + (idx < 3 ? "top" : "") + '">#' + (idx + 1) + "</td>" +
                '<td class="top">' + App.fmt(r.t) + "</td>" +
                "<td>" + esc((r.diff || "medium").toUpperCase()) + "</td>" +
                "<td>" + pls + "</td>" +
                "<td>" + esc(r.d || "") + "</td>" +
              "</tr>";
            }).join("") +
          "</tbody></table></div>";
    }

    subModal.style.display = "flex";
    subModal.innerHTML = '<div class="modal-box">' +
      '<div class="modal-head"><h3>Classements</h3><button type="button" class="back" id="mClose">Fermer</button></div>' +
      tabsHtml + bodyHtml +
    "</div>";

    document.getElementById("mClose").onclick = closeModals;
    var tBtns = subModal.querySelectorAll(".tabs-bar button");
    for (var i = 0; i < tBtns.length; i++) {
      tBtns[i].onclick = function () { showLeaderboard(App, this.getAttribute("data-tab")); };
    }
  }

  function showProfile(App) {
    var u = App.user;
    if (!u) return;
    var classes = (App.ency && App.ency.classes) || [];
    var mastHtml = '<div class="ency-grid">' + classes.map(function (c, i) {
      var m = (u.mastery && u.mastery[i]) || { games: 0, wins: 0, kills: 0, dmg: 0, bestWave: 0 };
      var pct = Math.min(100, Math.round((m.kills / 1000) * 100));
      var mastered = m.wins >= 3 && m.kills >= 1000;
      return '<div class="mast-card' + (mastered ? " mastered" : "") + '">' +
        '<div class="mast-head">' +
          '<div class="mast-left"><img class="p-ava" src="' + Sprites.getSkinDataUrl(i, 0) + '" alt=""><b>' + esc(c.name) + "</b></div>" +
          '<span class="mast-tier" style="color:' + (mastered ? "var(--gold)" : "var(--muted)") + '">' + (mastered ? "Maîtrisé" : pct + "%") + "</span>" +
        "</div>" +
        '<div class="mast-bar"><div class="mast-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="mast-meta"><span>Victoires : ' + m.wins + "</span><span>Kills : " + m.kills + "</span><span>Max Vague : " + m.bestWave + "</span></div>" +
      "</div>";
    }).join("") + "</div>";

    subModal.style.display = "flex";
    subModal.innerHTML = '<div class="modal-box">' +
      '<div class="modal-head"><h3>Profil · ' + esc(u.username) + '</h3><button type="button" class="back" id="mClose">Fermer</button></div>' +
      '<div class="stats">' +
        "<div><b>" + u.elo + "</b><small>ELO CLASSÉ</small></div>" +
        "<div><b>" + u.wins + " / " + u.games + "</b><small>VICTOIRES</small></div>" +
        "<div><b>" + u.kills + "</b><small>ÉLIMINATIONS</small></div>" +
        "<div><b>" + (u.totalRevives || 0) + "</b><small>RÉANIMATIONS</small></div>" +
      "</div>" +
      '<div class="hud-title"><span>Maîtrise des classes</span></div>' +
      mastHtml +
    "</div>";
    document.getElementById("mClose").onclick = closeModals;
  }

  // --- Encyclopédie complète ---
  function showEncyclopedia(App, tab) {
    var active = tab || "classes";
    var e = App.ency || {};
    var tabs = [
      ["classes", "Classes (" + (e.classes || []).length + ")"],
      ["upgrades", "Améliorations (" + (e.upgrades || []).length + ")"],
      ["combos", "Combos (" + ((e.combos || []).length + (e.super_combos || []).length) + ")"],
      ["enemies", "Bestiaire (" + ((e.enemies || []).length + (e.bosses || []).length) + ")"],
      ["waves", "Vagues (1–50)"],
      ["themes", "Zones, Coop & Ranked"],
      ["lore", "Chroniques"]
    ];
    var tabsHtml = '<div class="tabs-bar">' + tabs.map(function (t) {
      return '<button type="button" data-tab="' + t[0] + '" class="' + (active === t[0] ? "act" : "") + '">' + t[1] + "</button>";
    }).join("") + "</div>";

    var body = "";
    if (active === "classes") {
      body = '<div class="ency-grid">' + (e.classes || []).map(function (c, i) {
        var cid = c.id !== undefined ? c.id : i;
        return '<div class="e-card">' +
          '<b><img class="p-ava" src="' + Sprites.getSkinDataUrl(cid, 0) + '" alt="">' + esc(c.name) + "</b>" +
          '<span style="color:var(--gold);font-weight:700">' + esc(c.passive || "") + "</span>" +
          "<span>" + esc(c.bonus || "") + "</span>" +
          (c.desc ? "<em>" + esc(c.desc) + "</em>" : "") +
        "</div>";
      }).join("") + "</div>";
    } else if (active === "upgrades") {
      var rarBar = (e.rarities || []).length
        ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">' +
            (e.rarities || []).map(function (r) {
              return '<span class="rank-pill" style="border:1px solid ' + r.col + ';color:' + r.col + ';padding:2px 8px;border-radius:4px;font-size:.7rem">' +
                esc(r.name) + (r.mult ? " (×" + r.mult + ")" : "") + "</span>";
            }).join("") +
          "</div>"
        : "";
      body = rarBar + '<div class="ency-grid">' + (e.upgrades || []).map(function (u, idx) {
        var uid = u.id !== undefined ? u.id : idx;
        var ico = (Sprites.UP_IMGS && Sprites.UP_IMGS[uid]) ? '<img class="p-ava" src="' + Sprites.UP_IMGS[uid] + '" alt="">' : "";
        var maxTxt = u.max ? ' <small style="color:var(--muted)">(Max ×' + u.max + ")</small>" : "";
        return '<div class="e-card"><b>' + ico + esc(u.name || u.short) + maxTxt + "</b><span>" + esc(u.desc || "") + "</span></div>";
      }).join("") + "</div>";
    } else if (active === "combos") {
      body = '<div class="ency-grid">' +
        (e.combos || []).map(function (c) {
          return '<div class="e-card"><b>★ ' + esc(c.name) + "</b><span>Recette : <b>" + esc((c.req || []).join(" + ")) + "</b></span><em>" + esc(c.desc || "") + "</em></div>";
        }).join("") +
        (e.super_combos || []).map(function (s) {
          return '<div class="e-card sup"><b>✦ ' + esc(s.name) + "</b><span>Fusion ultime : <b>" + esc((s.req || []).join(" + ")) + "</b></span><em>" + esc(s.desc || "") + "</em></div>";
        }).join("") +
      "</div>";
    } else if (active === "enemies") {
      body = '<div class="ency-grid">' +
        (e.bosses || []).map(function (b, idx) {
          var col = (Sprites.BOSS_COLS && Sprites.BOSS_COLS[idx]) || "#d94e4e";
          var statsTxt = b.hp ? (" · PV base : " + b.hp) : "";
          return '<div class="e-card sup" style="border-color:' + col + '"><b style="color:' + col + '">BOSS · ' + esc(b.name) + " (" + esc(b.wave || "") + statsTxt + ")</b><span>" + esc(b.role || b.desc || "") + "</span></div>";
        }).join("") +
        (e.enemies || []).map(function (m, idx) {
          var col = (Sprites.EC && Sprites.EC[idx]) || "var(--text)";
          var meta = [];
          if (m.hp) meta.push("PV " + m.hp);
          if (m.dmg) meta.push("Dég. " + m.dmg);
          if (m.xp) meta.push("XP " + m.xp);
          var metaStr = meta.length ? (" · " + meta.join(" | ")) : "";
          return '<div class="e-card"><b style="color:' + col + '">' + esc(m.name) + " (Vague " + (m.waveMin || 1) + "+" + metaStr + ")</b><span>" + esc(m.role || m.desc || "") + "</span></div>";
        }).join("") +
      "</div>";
    } else if (active === "waves") {
      var waves = e.waves || [];
      body = '<div class="tbl-wrap" style="max-height:58vh;overflow-y:auto"><table class="stbl">' +
        "<thead><tr><th>Vague</th><th>Ennemis</th><th>PV ×</th><th>Types actifs</th><th>Alerte Boss</th></tr></thead><tbody>" +
        waves.map(function (w) {
          return '<tr class="' + (w.boss ? "me-row" : "") + '">' +
            "<td><b>" + w.wave + "</b></td>" +
            "<td>" + w.baseCount + "</td>" +
            "<td>×" + w.hpMult + "</td>" +
            '<td style="font-size:.7rem">' + esc((w.enemies || []).join(", ")) + "</td>" +
            '<td style="color:' + (w.boss ? "#ff9e9e" : "var(--muted)") + ';font-weight:700">' + esc(w.boss || "—") + "</td>" +
          "</tr>";
        }).join("") +
      "</tbody></table></div>";
    } else if (active === "lore") {
      body =
        '<div class="e-card" style="margin-bottom:8px"><b>La Chute de la Forteresse</b><span>Dressé sur une ligne de faille, le château abritait une rosace rituelle gravée à même la pierre. En ouvrant un portail d’invocation, les Nécromanciens de la cour ont brisé le cercle de confinement : une marée d’aberrations a englouti les remparts en une seule nuit.</span></div>' +
        '<div class="e-card" style="margin-bottom:8px"><b>Le Lien d’Escouade &amp; les Gemmes d’Éther</b><span>Les reconquérants scellent un lien d’âme qui renforce leurs armes lorsqu’ils tiennent la ligne côte à côte. Chaque monstre banni libère une gemme d’éther permettant d’éveiller des Combos et Super-Combos.</span></div>' +
        '<div class="hud-title"><span>Les Cinq Ailes du Château</span></div>' +
        '<div class="ency-grid">' + (e.themes || []).map(function (th, idx) {
          return '<div class="e-card" style="border-color:' + th.accent + '"><b style="color:' + th.accent + '">' + esc(th.wing || th.name) + " (Vagues " + (idx * 10 + 1) + "–" + ((idx + 1) * 10) + ")</b><span>" + esc(th.lore || "") + "</span><em>Gardien : " + esc(th.boss || "") + "</em></div>";
        }).join("") + "</div>";
    } else {
      var diffsObj = e.difficulties || {};
      var diffCards = Object.keys(diffsObj).map(function (dk) {
        var df = diffsObj[dk];
        return '<div class="e-card" style="border-color:' + df.col + '"><b style="color:' + df.col + '">' + esc(df.name) + "</b><span>" + esc(df.desc || "") + "</span></div>";
      }).join("");
      var themeCards = (e.themes || []).map(function (th, idx) {
        var wStart = idx * 10 + 1;
        var wEnd = (idx + 1) * 10;
        return '<div class="e-card" style="border-color:' + th.accent + '"><b style="color:' + th.accent + '">' + esc(th.name) + " (Vagues " + wStart + "–" + wEnd + ")</b><span>Gardien : <b>" + esc(th.boss || "") + "</b></span></div>";
      }).join("");
      var rankCards = (e.ranks || []).map(function (rk) {
        return '<span class="rank-pill" style="border:1px solid ' + rk.col + ';color:' + rk.col + ';padding:3px 9px;border-radius:4px;font-size:.72rem">' +
          esc(rk.name) + " (" + (rk.minElo || 0) + "+ Elo)</span>";
      }).join("");
      var coopCards =
        '<div class="e-card"><b>Lien d’escouade (&lt; 205 px)</b><span>Lien actif : +10 % dégâts, +12 % cadence, +5 % armure. Lien complet (tous reliés) : +25 % dégâts, +22 % cadence, +12 % armure, +8 % vitesse.</span></div>' +
        '<div class="e-card"><b>Réanimation &amp; Boss</b><span>Reste dans le cercle d’un allié à terre (2,2 s) pour le relever à 65 % PV. Vaincre un boss offre +1 niveau et +1 relance à toute l’escouade.</span></div>';

      body = '<div class="hud-title"><span>Synergies Coopératives</span></div><div class="ency-grid" style="margin-bottom:8px">' + coopCards + "</div>" +
        '<div class="hud-title"><span>Modes de difficulté</span></div><div class="ency-grid" style="margin-bottom:8px">' + diffCards + "</div>" +
        '<div class="hud-title"><span>Zones de l’arène</span></div><div class="ency-grid" style="margin-bottom:8px">' + themeCards + "</div>" +
        '<div class="hud-title"><span>Paliers Classé (Ranked)</span></div><div style="display:flex;flex-wrap:wrap;gap:6px">' + rankCards + "</div>";
    }

    subModal.style.display = "flex";
    subModal.innerHTML = '<div class="modal-box">' +
      '<div class="modal-head"><h3>Encyclopédie complète</h3><button type="button" class="back" id="mClose">Fermer</button></div>' +
      tabsHtml + body +
    "</div>";

    document.getElementById("mClose").onclick = closeModals;
    var btns = subModal.querySelectorAll(".tabs-bar button");
    for (var i = 0; i < btns.length; i++) {
      btns[i].onclick = function () { showEncyclopedia(App, this.getAttribute("data-tab")); };
    }
  }

  function showPatchNotes(App) {
    var html = (App.patchNotes || []).map(function (p) {
      return '<div class="pn-ver' + (p.latest ? " latest" : "") + '">' +
        "<h4><span>" + esc(p.version) + "</span><span>" + esc(p.date || "") + "</span></h4>" +
        "<ul>" + (p.items || []).map(function (it) { return "<li>" + esc(it) + "</li>"; }).join("") + "</ul>" +
      "</div>";
    }).join("");

    subModal.style.display = "flex";
    subModal.innerHTML = '<div class="modal-box">' +
      '<div class="modal-head"><h3>Notes de patch</h3><button type="button" class="back" id="mClose">Fermer</button></div>' +
      html +
    "</div>";
    document.getElementById("mClose").onclick = closeModals;
  }

  syncViewportLayout();

  return {
    clearKeys: clearKeys,
    toast: toast,
    closeModals: closeModals,
    handleKeyRebind: handleKeyRebind,
    renderChat: renderChat,
    showHome: showHome,
    updateFromState: updateFromState,
    updateTabModal: updateTabModal
  };
})();