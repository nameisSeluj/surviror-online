window.Render = (function () {
  var VIEW_W = 800, VIEW_H = 560, TAU = Math.PI * 2;
  var FONT = '"Trebuchet MS","Segoe UI",sans-serif';
  var SERIF = 'Georgia,"Times New Roman",serif';
  var lastThemeId = -1;
  var cam = { x: 400, y: 280, init: false };

  var BOSS_RADII = [32, 26, 28, 34, 34, 29, 35, 28, 30, 38];

  var FX = {
    PA: [], DEC: [], RINGS: [], FLOATS: [],
    TR: [[], [], [], [], [], []],
    shake: 0, hurtFlash: 0, flashE: {}
  };

  function triggerHurt() {
    FX.hurtFlash = 1.0;
    FX.shake = Math.max(FX.shake, 7);
  }

  function addRing(x, y, rMax, c, lw) {
    if (FX.RINGS.length >= 26) FX.RINGS.shift();
    FX.RINGS.push({ x: x, y: y, r: 6, rm: rMax, c: c, lw: lw || 3, l: 0.38, ml: 0.38 });
  }
  function addFloat(x, y, txt, c) {
    if (FX.FLOATS.length >= 32) FX.FLOATS.shift();
    FX.FLOATS.push({ x: x, y: y, txt: txt, c: c, l: 1.2, ml: 1.2 });
  }
  function burst(x, y, c, n, stain) {
    for (var i = 0; i < n; i++) {
      if (FX.PA.length >= 180) FX.PA.shift();
      var a = Math.random() * TAU, s = 35 + Math.random() * 125;
      FX.PA.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 0.26 + Math.random() * 0.28, ml: 0.54, sz: 2 + Math.random() * 3.2, c: c });
    }
    if (stain) {
      if (FX.DEC.length >= 120) FX.DEC.shift();
      FX.DEC.push({ x: x + (Math.random() - 0.5) * 8, y: y + (Math.random() - 0.5) * 8, r: 4 + Math.random() * 7, c: c, a: 0.24 });
    }
  }
  function resetFx() {
    FX.PA = []; FX.DEC = []; FX.RINGS = []; FX.FLOATS = [];
    FX.TR = [[], [], [], [], [], []]; FX.shake = 0; FX.hurtFlash = 0; FX.flashE = {};
    lastThemeId = -1;
    cam.init = false;
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawBossAuraAndCrown(ctx, bk, r, tt, hit) {
    if (hit) return;
    if (bk === 5) {
      // Archonte du Néant : vortex gravitationnel magenta/violet
      ctx.strokeStyle = "rgba(232, 121, 249, 0.55)";
      ctx.lineWidth = 2;
      for (var v = 0; v < 3; v++) {
        var sa = tt * 2.6 + v * (TAU / 3);
        ctx.beginPath();
        ctx.arc(0, 0, r + 9 + v * 4, sa, sa + 1.3);
        ctx.stroke();
      }
    } else if (bk === 6) {
      // Colosse d'Airain : blindage forgé crénelé
      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, tt * 0.8, tt * 0.8 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (bk === 7) {
      // Matriarche Spectrale : halo d'âmes éthérées
      ctx.fillStyle = "rgba(16, 185, 129, 0.16)";
      ctx.beginPath();
      ctx.arc(0, 0, r + 14 + Math.sin(tt * 5) * 3, 0, TAU);
      ctx.fill();
    } else if (bk === 8) {
      // Inquisiteur Solaire : couronne de rayons solaires
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 2.2;
      for (var s = 0; s < 8; s++) {
        var ra = tt * 1.5 + s * (TAU / 8);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ra) * (r + 3), Math.sin(ra) * (r + 3));
        ctx.lineTo(Math.cos(ra) * (r + 13), Math.sin(ra) * (r + 13));
        ctx.stroke();
      }
    } else if (bk === 9) {
      // Malakor, l'Archinécromancien : cercle rituel nécrotique + couronne dorée
      ctx.strokeStyle = "rgba(74, 222, 128, 0.65)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 12, -tt * 1.4, -tt * 1.4 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      // Couronne maudite au sommet
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#120d0a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-14, -r + 4);
      ctx.lineTo(-16, -r - 12);
      ctx.lineTo(-7, -r - 4);
      ctx.lineTo(0, -r - 16);
      ctx.lineTo(7, -r - 4);
      ctx.lineTo(16, -r - 12);
      ctx.lineTo(14, -r + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  function drawEnemy(ctx, e, x, y, hit, a, tt, paused) {
    var k = e[2], bk = e[4] || 0, charging = e[5] || 0, slowed = e[6] || 0;
    var r = k === 4 ? (BOSS_RADII[bk] || 31) : (Sprites.ER[k] || 11);
    var c = k === 4 ? (Sprites.BOSS_COLS[bk] || "#9e2a3b") : (Sprites.EC[k] || "#c94a4a");
    var step = paused ? 0 : Math.sin(tt * ((k === 1 || k === 6 || charging) ? 22 : 12) + x * 0.09);

    ctx.fillStyle = "rgba(8,6,5,.48)";
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.85, r * 0.94, r * 0.36, 0, 0, TAU); ctx.fill();

    ctx.save();
    ctx.translate(x, y - Math.abs(step) * 1.8);
    if (k === 5 || (k === 4 && bk === 7)) ctx.globalAlpha = 0.80;

    if (k === 4) drawBossAuraAndCrown(ctx, bk, r, tt, hit);

    // Corps principal (Malakor possède un cœur obsidienne bordé de vert nécrotique)
    if (k === 4 && bk === 9 && !hit) {
      ctx.fillStyle = "#1e1b4b";
    } else {
      ctx.fillStyle = k === 6 ? (Math.floor(tt * 14) % 2 ? "#ff9f1c" : "#e04819") : (hit ? "#fff" : (slowed ? "#5bc0eb" : c));
    }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();

    ctx.strokeStyle = charging ? "#ffd166" : (slowed ? "#aef2ff" : (k === 4 && bk === 9 ? "#4ade80" : "#120d0a"));
    ctx.lineWidth = k === 4 ? 3.4 : 2.2;
    ctx.stroke();

    if (!hit) {
      for (var s = -1; s <= 1; s += 2) {
        var ex = Math.cos(a) * r * 0.38 + Math.cos(a + 1.57) * s * r * 0.35;
        var ey = Math.sin(a) * r * 0.38 + Math.sin(a + 1.57) * s * r * 0.35;
        ctx.fillStyle = (k === 4 && bk === 9) ? "#4ade80" : ((k === 4 || k === 6) ? "#ffd166" : "#f5ebd6");
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.24, 0, TAU); ctx.fill();
        ctx.fillStyle = "#120d0a";
        ctx.beginPath(); ctx.arc(ex + Math.cos(a) * r * 0.08, ey + Math.sin(a) * r * 0.08, r * 0.12, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();

    if (k === 2 || k === 7 || k === 9) {
      ctx.fillStyle = "#120d0a"; rr(ctx, x - r - 1, y - r - 14, r * 2 + 2, 5, 2); ctx.fill();
      ctx.fillStyle = "#d94e4e"; rr(ctx, x - r, y - r - 13, Math.max(2, r * 2 * e[3] / 100), 3, 1); ctx.fill();
    }
  }

  function drawPlayer(ctx, S, visOa, p, i, v, aimAngle, tt, pName) {
    var c = Sprites.CO[i % 6], cd = Sprites.CO_DARK[i % 6], T = FX.TR[i];
    var skin = p[16] || 0, frostR = p[18] || 0, drones = p[21] || 0;
    var orbRad = p[22] || 62, orbSize = p[23] || 1.0, isDc = p[24] === 1;
    var spd2 = (v.vx || 0) * (v.vx || 0) + (v.vy || 0) * (v.vy || 0);
    var bob = S.pz ? 0 : Math.sin(tt * 15 + i) * 2.2 * Math.min(1, spd2 / 14000);

    if (p[4]) {
      var revBy = p[17] || 0;
      ctx.strokeStyle = revBy > 1 ? "rgba(89,184,120,.45)" : "rgba(240,230,214,.20)";
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(v.x, v.y, 62, 0, TAU); ctx.stroke();
      ctx.strokeStyle = revBy > 1 ? "#59b878" : c; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(v.x, v.y, 21, -1.57, -1.57 + TAU * p[5] / 2.2); ctx.stroke();
      ctx.fillStyle = "#5c5349"; ctx.strokeStyle = "#120d0a"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(v.x, v.y, 10, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f0e6d6"; ctx.font = "bold 10px " + FONT; ctx.textAlign = "center";
      ctx.fillText(pName + " (À TERRE)", v.x, v.y - 29);
      return;
    }

    if (frostR > 0) {
      ctx.fillStyle = "rgba(124,232,255,0.09)";
      ctx.beginPath(); ctx.arc(v.x, v.y, frostR, 0, TAU); ctx.fill();
      ctx.strokeStyle = "rgba(124,232,255,0.34)"; ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    if (p[6]) {
      ctx.strokeStyle = "rgba(126,224,155,.65)"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(v.x, v.y, 17 + Math.sin(tt * 14) * 1.5, 0, TAU); ctx.stroke();
    }
    if (i === S.me) {
      ctx.strokeStyle = "rgba(240,230,214,.08)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(v.x, v.y, p[8], 0, TAU); ctx.stroke();
    }

    for (var k = 0; k < T.length; k += 2) {
      var f = k / T.length;
      ctx.fillStyle = "rgba(20,17,14," + (f * 0.28) + ")";
      ctx.beginPath(); ctx.arc(T[k].x, T[k].y, 4.2 * f, 0, TAU); ctx.fill();
    }

    var kick = (v.recoil || 0) * 4.5;
    ctx.save();
    ctx.translate(v.x, v.y - Math.abs(bob)); ctx.rotate(aimAngle);
    ctx.fillStyle = "#4a423a"; ctx.strokeStyle = "#120d0a"; ctx.lineWidth = 2;
    rr(ctx, 4 - kick, -3, 13, 6, 2); ctx.fill(); ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(v.x, v.y - Math.abs(bob));
    ctx.globalAlpha = isDc ? 0.5 : (p[6] && Math.floor(tt * 20) % 2 ? 0.45 : 1);
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = cd; ctx.beginPath(); ctx.arc(0, 2, 9.5, 0.2, Math.PI - 0.2); ctx.fill();
    ctx.strokeStyle = "#120d0a"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.stroke();

    if (skin !== 5) {
      ctx.fillStyle = "#f5ebd6";
      ctx.beginPath(); ctx.arc(Math.cos(aimAngle) * 3.5, Math.sin(aimAngle) * 3.5, 4.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#120d0a"; ctx.lineWidth = 1.5; ctx.stroke();
    }
    Sprites.drawSkinDetail(ctx, skin, aimAngle);
    ctx.restore();
    ctx.globalAlpha = 1;

    if (drones > 0) {
      var dy = v.y - 20 + Math.sin(tt * 6 + i) * 2.5;
      ctx.fillStyle = "#e5a93c"; ctx.strokeStyle = "#120d0a"; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(v.x, dy, 5, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#66f7ff"; ctx.beginPath(); ctx.arc(v.x, dy, 2, 0, TAU); ctx.fill();
    }

    if (p[10]) {
      var ospd = p[14] || 1;
      var bigBlade = orbSize > 1.25;
      ctx.strokeStyle = bigBlade ? "rgba(255, 209, 102, 0.16)" : "rgba(216, 207, 192, 0.10)";
      ctx.lineWidth = bigBlade ? 3 : 1.5;
      ctx.beginPath(); ctx.arc(v.x, v.y, orbRad, 0, TAU); ctx.stroke();

      for (var q = 0; q < p[10]; q++) {
        var oa = visOa * ospd + q * TAU / p[10];
        var bx = v.x + Math.cos(oa) * orbRad;
        var by = v.y + Math.sin(oa) * orbRad;

        ctx.strokeStyle = bigBlade ? "rgba(255, 159, 28, 0.45)" : "rgba(255, 255, 255, 0.25)";
        ctx.lineWidth = 4 * orbSize;
        ctx.beginPath();
        ctx.arc(v.x, v.y, orbRad, oa - 0.35, oa);
        ctx.stroke();

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(oa + 1.57);
        ctx.scale(orbSize, orbSize);
        ctx.fillStyle = bigBlade ? "#ffd166" : "#e6dfd3";
        ctx.strokeStyle = "#120d0a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(6.5, 0);
        ctx.lineTo(0, 11);
        ctx.lineTo(-6.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.fillStyle = isDc ? "#ff9e9e" : (i === S.me ? "#ffd166" : "#f0e6d6");
    ctx.font = "bold 10px " + FONT;
    ctx.textAlign = "center";
    ctx.fillText(isDc ? (pName + " (DÉCO)") : pName, v.x, v.y - (drones > 0 ? 30 : 21));
  }

  function drawOffscreenIndicators(ctx, S, App, camX, camY) {
    S.p.forEach(function (p, pi) {
      if (pi === S.me || !p[4] || !App.vis[pi]) return;
      drawEdgeMarker(ctx, App.vis[pi].x - camX, App.vis[pi].y - camY, Sprites.CO[pi % 6], "RÉA");
    });
    S.E.forEach(function (e, idx) {
      if (e[2] !== 4) return;
      var eid = e[7] !== undefined ? e[7] : ("i_" + idx);
      var ve = App.visE && App.visE[eid];
      var ex = (ve ? ve.x : e[0]) - camX;
      var ey = (ve ? ve.y : e[1]) - camY;
      var col = Sprites.BOSS_COLS[e[4] || 0] || "#ff4d4d";
      drawEdgeMarker(ctx, ex, ey, col, "BOSS");
    });
  }

  function drawEdgeMarker(ctx, sx, sy, col, label) {
    if (sx >= 16 && sx <= VIEW_W - 16 && sy >= 16 && sy <= VIEW_H - 16) return;
    var cx = VIEW_W / 2, cy = VIEW_H / 2;
    var ang = Math.atan2(sy - cy, sx - cx);
    var mx = Math.max(24, Math.min(VIEW_W - 24, cx + Math.cos(ang) * (VIEW_W / 2 - 28)));
    var my = Math.max(58, Math.min(VIEW_H - 26, cy + Math.sin(ang) * (VIEW_H / 2 - 34)));

    ctx.save();
    ctx.translate(mx, my);
    ctx.fillStyle = "#161310";
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.font = "bold 7.5px " + FONT;
    ctx.textAlign = "center";
    ctx.fillText(label, 0, 2.5);
    ctx.restore();
  }

  function drawMinimap(ctx, S, App, mapW, mapH, obstacles, camX, camY) {
    var mw = 128, mh = Math.round(mw * (mapH / mapW));
    var mx = VIEW_W - mw - 10, my = VIEW_H - mh - 10;
    var sx = mw / mapW, sy = mh / mapH;

    ctx.save();
    ctx.fillStyle = "rgba(14, 11, 9, 0.78)";
    ctx.strokeStyle = "#463b30";
    ctx.lineWidth = 1.5;
    rr(ctx, mx, my, mw, mh, 4);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(229, 169, 60, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(mx + (mapW / 2) * sx, my + (mapH / 2) * sy, 12, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = "#5a4d3f";
    obstacles.forEach(function (obs) {
      if (obs.shape === "circle") {
        ctx.beginPath();
        ctx.arc(mx + obs.x * sx, my + obs.y * sy, Math.max(1.5, obs.r * sx), 0, TAU);
        ctx.fill();
      } else {
        ctx.fillRect(mx + obs.x * sx, my + obs.y * sy, Math.max(2, obs.w * sx), Math.max(2, obs.h * sy));
      }
    });

    S.E.forEach(function (e) {
      var isBoss = e[2] === 4;
      ctx.fillStyle = isBoss ? (Sprites.BOSS_COLS[e[4] || 0] || "#ffd166") : "#d94e4e";
      var er = isBoss ? 3.2 : 1.2;
      ctx.fillRect(mx + e[0] * sx - er / 2, my + e[1] * sy - er / 2, er, er);
    });

    S.p.forEach(function (p, pi) {
      var v = App.vis[pi];
      var px = v ? v.x : p[0];
      var py = v ? v.y : p[1];
      ctx.fillStyle = p[4] ? "#7a7064" : Sprites.CO[pi % 6];
      ctx.beginPath();
      ctx.arc(mx + px * sx, my + py * sy, pi === S.me ? 2.6 : 2, 0, TAU);
      ctx.fill();
    });

    ctx.strokeStyle = "rgba(240, 230, 214, 0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(mx + camX * sx, my + camY * sy, VIEW_W * sx, VIEW_H * sy);
    ctx.restore();
  }

  function drawFrame(ctx, App, tt) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (ctx.canvas.width !== VIEW_W * dpr || ctx.canvas.height !== VIEW_H * dpr) {
      ctx.canvas.width = VIEW_W * dpr;
      ctx.canvas.height = VIEW_H * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var S = App.S;
    var mapInfo = (App.ency && App.ency.map) || {};
    var mapW = (S && S.mapW) || mapInfo.w || 1600;
    var mapH = (S && S.mapH) || mapInfo.h || 1120;
    var obstacles = mapInfo.obstacles || [];

    var themes = (App.ency && App.ency.themes) || [];
    var thIdx = S ? (S.th || 0) : 0;
    var curTheme = themes[thIdx] || null;
    if (S && S.st === "play" && lastThemeId !== -1 && lastThemeId !== thIdx && curTheme) {
      UI.toast((curTheme.wing || curTheme.name) + " — " + (curTheme.lore || ""), curTheme.accent || "#ffd166");
    }
    if (S && S.st === "play") lastThemeId = thIdx;

    if (FX.hurtFlash > 0) {
      FX.hurtFlash = Math.max(0, FX.hurtFlash - 0.045);
    }

    var focusX = mapW / 2, focusY = mapH / 2;
    if (S && S.p && S.p.length) {
      var meIdx = S.me || 0;
      var meV = App.vis[meIdx];
      if (S.p[meIdx] && S.p[meIdx][4]) {
        for (var a = 0; a < S.p.length; a++) {
          if (!S.p[a][4] && App.vis[a]) { meV = App.vis[a]; break; }
        }
      }
      if (meV) { focusX = meV.x; focusY = meV.y; }
      else if (S.p[meIdx]) { focusX = S.p[meIdx][0]; focusY = S.p[meIdx][1]; }
    }
    var targetCamX = Math.max(0, Math.min(mapW - VIEW_W, focusX - VIEW_W / 2));
    var targetCamY = Math.max(0, Math.min(mapH - VIEW_H, focusY - VIEW_H / 2));
    if (!cam.init) {
      cam.x = targetCamX;
      cam.y = targetCamY;
      cam.init = true;
    } else {
      cam.x += (targetCamX - cam.x) * 0.16;
      cam.y += (targetCamY - cam.y) * 0.16;
    }
    App.cam = { x: cam.x, y: cam.y };

    var bgImg = Sprites.createArenaBg(mapW, mapH, curTheme);
    ctx.save();
    var shX = 0, shY = 0;
    if (FX.shake > 0 && !(S && S.pz) && (!window.SoundFX || SoundFX.settings.shake)) {
      shX = (Math.random() - 0.5) * FX.shake;
      shY = (Math.random() - 0.5) * FX.shake;
    }
    ctx.translate(-cam.x + shX, -cam.y + shY);

    var sx = Math.max(0, Math.floor(cam.x));
    var sy = Math.max(0, Math.floor(cam.y));
    var sw = Math.min(mapW - sx, VIEW_W + 4);
    var sh = Math.min(mapH - sy, VIEW_H + 4);
    ctx.drawImage(bgImg, sx, sy, sw, sh, sx, sy, sw, sh);

    var riftPulse = 0.14 + Math.sin(tt * 3.2) * 0.06 + (S && S.bn ? 0.12 : 0);
    var rg = ctx.createRadialGradient(mapW / 2, mapH / 2, 12, mapW / 2, mapH / 2, 165);
    rg.addColorStop(0, (curTheme && curTheme.rift) || "#ff7b29");
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = riftPulse;
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(mapW / 2, mapH / 2, 165, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;

    obstacles.forEach(function (obs) {
      if (obs.kind !== "brazier") return;
      var bg2 = ctx.createRadialGradient(obs.x, obs.y - 10, 6, obs.x, obs.y - 10, 115);
      bg2.addColorStop(0, "rgba(255, 190, 90, 0.16)");
      bg2.addColorStop(1, "rgba(255, 190, 90, 0)");
      ctx.fillStyle = bg2;
      ctx.beginPath(); ctx.arc(obs.x, obs.y - 10, 115, 0, TAU); ctx.fill();
    });

    FX.DEC.forEach(function (d) { ctx.globalAlpha = d.a; ctx.fillStyle = d.c; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill(); });
    ctx.globalAlpha = 1;
    FX.RINGS.forEach(function (rg2) {
      var a = Math.max(0, rg2.l / rg2.ml);
      ctx.globalAlpha = a * 0.85; ctx.strokeStyle = rg2.c; ctx.lineWidth = rg2.lw * a;
      ctx.beginPath(); ctx.arc(rg2.x, rg2.y, rg2.r, 0, TAU); ctx.stroke();
    });
    ctx.globalAlpha = 1;

    if (S && S.st !== "lobby") {
      var snapDt = S.pz ? 0 : (App.snapElapsed || 0);
      var gemImg = Sprites.getGemSprite();
      S.G.forEach(function (g) { ctx.drawImage(gemImg, g[0] - 8, g[1] - 9 + (S.pz ? 0 : Math.sin(tt * 4.5 + g[0]) * 2)); });

      (S.lks || []).forEach(function (pair) {
        var v0 = App.vis[pair[0]], v1 = App.vis[pair[1]];
        if (!v0 || !v1) return;
        ctx.strokeStyle = S.flk ? "#ffd166" : "#e5a93c"; ctx.lineWidth = S.flk ? 3 : 2;
        if (!S.flk) ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(v0.x, v0.y); ctx.lineTo(v1.x, v1.y); ctx.stroke();
        if (!S.flk) ctx.setLineDash([]);
      });

      var drawList = [];
      obstacles.forEach(function (obs) {
        var baseY = obs.shape === "circle" ? obs.y : (obs.y + obs.h);
        drawList.push({ y: baseY, kind: "obs", data: obs });
      });
      S.E.forEach(function (e, idx) {
        var eid = e[7] !== undefined ? e[7] : ("i_" + idx);
        var ve = App.visE && App.visE[eid];
        var ex = ve ? ve.x : e[0];
        var ey = ve ? ve.y : e[1];
        drawList.push({ y: ey, kind: "enemy", data: e, x: ex, ey: ey, hit: ve ? (ve.flash > 0) : false });
      });
      S.p.forEach(function (p, pi) {
        var v = App.vis[pi];
        if (v) drawList.push({ y: v.y, kind: "player", data: p, pi: pi, v: v });
      });
      drawList.sort(function (a, b) { return a.y - b.y; });

      drawList.forEach(function (item) {
        if (item.kind === "obs") {
          Sprites.drawObstacle(ctx, item.data, curTheme, tt);
        } else if (item.kind === "enemy") {
          var ang = 0, nd = 1e12;
          for (var j = 0; j < S.p.length; j++) {
            if (S.p[j][4] || !App.vis[j]) continue;
            var dx = App.vis[j].x - item.x, dy = App.vis[j].y - item.ey, d2 = dx * dx + dy * dy;
            if (d2 < nd) { nd = d2; ang = Math.atan2(dy, dx); }
          }
          drawEnemy(ctx, item.data, item.x, item.ey, item.hit, ang, tt, S.pz);
        } else {
          var aim = 0, nd2 = 1e12;
          S.E.forEach(function (e, eIdx) {
            var eid = e[7] !== undefined ? e[7] : ("i_" + eIdx);
            var ve = App.visE && App.visE[eid];
            var ex = ve ? ve.x : e[0];
            var ey = ve ? ve.y : e[1];
            var d2 = (ex - item.v.x) * (ex - item.v.x) + (ey - item.v.y) * (ey - item.v.y);
            if (d2 < nd2) { nd2 = d2; aim = Math.atan2(ey - item.v.y, ex - item.v.x); }
          });
          drawPlayer(ctx, S, App.visOa || S.oa, item.data, item.pi, item.v, aim, tt, App.pName(item.pi));
        }
      });

      S.B.forEach(function (b) {
        var bx = b[0] + b[2] * snapDt;
        var by = b[1] + b[3] * snapDt;
        ctx.strokeStyle = "#120d0a"; ctx.lineWidth = b[5] ? 6.5 : 5; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(bx - b[2] * 0.034, by - b[3] * 0.034); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = Sprites.CO[b[4] % 6]; ctx.lineWidth = b[5] ? 3.8 : 2.5;
        ctx.beginPath(); ctx.moveTo(bx - b[2] * 0.034, by - b[3] * 0.034); ctx.lineTo(bx, by); ctx.stroke();
      });

      var pulse = 1 + Math.sin(tt * 16) * 0.14;
      S.X.forEach(function (xb) {
        var xx = xb[0] + (xb[2] || 0) * snapDt;
        var xy = xb[1] + (xb[3] || 0) * snapDt;
        ctx.fillStyle = "rgba(255, 46, 85, 0.34)";
        ctx.beginPath(); ctx.arc(xx, xy, 10.5 * pulse, 0, TAU); ctx.fill();
        ctx.fillStyle = "#ff2e55";
        ctx.strokeStyle = "#fff3b0";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(xx, xy, 5.6, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(xx, xy, 2.3, 0, TAU); ctx.fill();
      });

      FX.PA.forEach(function (pt) { ctx.globalAlpha = Math.max(0, pt.l / pt.ml); ctx.fillStyle = pt.c; ctx.fillRect(pt.x - pt.sz / 2, pt.y - pt.sz / 2, pt.sz, pt.sz); });
      ctx.globalAlpha = 1;
      FX.FLOATS.forEach(function (fl) {
        ctx.globalAlpha = Math.min(1, fl.l / fl.ml * 1.5); ctx.font = "bold 11px " + FONT; ctx.textAlign = "center";
        ctx.fillStyle = "#120d0a"; ctx.fillText(fl.txt, fl.x + 1, fl.y + 1);
        ctx.fillStyle = fl.c; ctx.fillText(fl.txt, fl.x, fl.y);
      });
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Vignette atmosphérique autour de l'écran
    var vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.32, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.72);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(8,6,5,0.48)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Effet visuel quand le joueur local subit des dégâts (flash rouge périphérique)
    if (FX.hurtFlash > 0) {
      var hg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.24, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.68);
      hg.addColorStop(0, "rgba(217, 46, 46, 0)");
      hg.addColorStop(1, "rgba(220, 38, 38, " + (FX.hurtFlash * 0.55).toFixed(3) + ")");
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    if (S && S.st !== "lobby") {
      drawOffscreenIndicators(ctx, S, App, cam.x, cam.y);
      drawMinimap(ctx, S, App, mapW, mapH, obstacles, cam.x, cam.y);

      ctx.fillStyle = "#120d0a"; ctx.fillRect(0, 0, VIEW_W, 8);
      ctx.fillStyle = "#3fa796"; ctx.fillRect(0, 0, VIEW_W * Math.min(1, S.xp / S.nd), 7);

      ctx.fillStyle = "#e5a93c"; ctx.font = "bold 20px " + SERIF; ctx.textAlign = "center";
      ctx.fillText("VAGUE " + S.wv + " / " + (S.mw || 50), VIEW_W / 2, 29);
      ctx.fillStyle = "#cbbba6"; ctx.font = "bold 11px " + FONT;
      var wingLabel = curTheme ? ((curTheme.wing || curTheme.name) + "  ·  ") : "";
      ctx.fillText(wingLabel + "Restants : " + S.rem + "  ·  Niveau escouade : " + S.l, VIEW_W / 2, 44);

      if (S.bn) {
        var bw = 340, bx = (VIEW_W - bw) / 2, by = 54;
        rr(ctx, bx, by, bw, 16, 4); ctx.fillStyle = "#161310"; ctx.fill();
        if (S.bh > 0) { rr(ctx, bx + 2, by + 2, Math.max(4, (bw - 4) * S.bh / 100), 12, 2); ctx.fillStyle = "#d94e4e"; ctx.fill(); }
        rr(ctx, bx, by, bw, 16, 4); ctx.strokeStyle = "#e5a93c"; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = "#f0e6d6"; ctx.font = "bold 9.5px " + FONT; ctx.textAlign = "center";
        ctx.fillText(S.bn.toUpperCase() + " — " + S.bh + "%", VIEW_W / 2, by + 12);
      }

      if (S.pz && !S.mpz) {
        ctx.fillStyle = "rgba(10,8,6,.76)"; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        ctx.fillStyle = "#e5a93c"; ctx.font = "bold 26px " + SERIF; ctx.textAlign = "center";
        ctx.fillText("PAUSE — NIVEAU " + S.l, VIEW_W / 2, VIEW_H / 2 - 96);
        ctx.fillStyle = "#f0e6d6"; ctx.font = "bold 13px " + FONT;
        ctx.fillText((S.ch && S.ch.length) ? "Choisis une amélioration (sélection auto dans " + (S.pt || 15) + " s)" : "En attente de l’escouade…", VIEW_W / 2, VIEW_H / 2 - 68);
      }
    }
  }

  return {
    FX: FX, triggerHurt: triggerHurt,
    addRing: addRing, addFloat: addFloat, burst: burst, resetFx: resetFx, drawFrame: drawFrame
  };
})();