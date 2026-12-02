window.Sprites = (function () {
  var TAU = Math.PI * 2;
  var CO = ["#59b878", "#5b8fd9", "#e09a3e", "#d96277", "#9b6bd9", "#45b8b0"];
  var CO_DARK = ["#2b663f", "#2c4f87", "#8c5a19", "#853040", "#573485", "#226964"];
  var EC = ["#c94a4a", "#d97b38", "#7e52a0", "#cbb042", "#9e2a3b", "#4fb3bf", "#ff6b2b", "#b8432e", "#4e8c6f", "#8e44ad"];
  var ER = [11, 8, 17, 10, 30, 10, 9, 13, 12, 13];
  var BOSS_COLS = [
    "#9e2a3b", // 0: Colosse de Braise
    "#c4492b", // 1: Faucheur Écarlate
    "#3b7a9e", // 2: Léviathan Astral
    "#7a3b9e", // 3: Matriarche Virulente
    "#b88628", // 4: Seigneur du Néant
    "#6c2bd9", // 5: Archonte du Néant
    "#b45309", // 6: Colosse d'Airain
    "#10b981", // 7: Matriarche Spectrale
    "#eab308", // 8: Inquisiteur Solaire
    "#4ade80"  // 9: Malakor, l'Archinécromancien
  ];

  function svgUri(inner) {
    return "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' + inner + "</svg>");
  }

  // Aligné sur les 17 IDs de UPGRADES (0..16)
  var UP_IMGS = [
    svgUri('<path d="M24 4L28 8L13 23L9 19Z" fill="#e5a93c"/><path d="M7 21L11 25L6 28L4 26Z" fill="#d94e4e"/>'),
    svgUri('<path d="M18 3L8 17h7l-2 12 11-14h-7z" fill="#ffd166" stroke="#8c5a19" stroke-width="1.5"/>'),
    svgUri('<path d="M6 24L12 8M16 24V6M26 24L20 8" stroke="#5b8fd9" stroke-width="3" stroke-linecap="round"/>'),
    svgUri('<line x1="3" y1="16" x2="29" y2="16" stroke="#e5a93c" stroke-width="3"/><polygon points="29,16 22,11 22,21" fill="#ffd166"/><rect x="13" y="7" width="4" height="18" rx="1" fill="#d96277"/>'),
    svgUri('<path d="M5 22c6 0 11-4 14-11l7 4c-3 7-9 11-18 11z" fill="#59b878"/>'),
    svgUri('<path d="M16 4C16 4 7 14 7 20a9 9 0 0018 0C25 14 16 4 16 4z" fill="#e05656" stroke="#120d0a" stroke-width="1.5"/>'),
    svgUri('<path d="M16 3L27 7v8c0 7.5-4.8 12.2-11 14C9.8 27.2 5 22.5 5 15V7z" fill="#5b8fd9"/><path d="M16 10v10M11 15h10" stroke="#f0e6d6" stroke-width="2.6"/>'),
    svgUri('<circle cx="16" cy="16" r="9" fill="none" stroke="#9c8e7c" stroke-dasharray="3 3" stroke-width="1.6"/><polygon points="16,2 20,8 16,12 12,8" fill="#ffd166"/><polygon points="16,30 20,24 16,20 12,24" fill="#ffd166"/>'),
    svgUri('<polygon points="16,3 27,9 27,23 16,29 5,23 5,9" fill="none" stroke="#66f7ff" stroke-width="2.6"/><circle cx="16" cy="16" r="5" fill="#45b8b0"/>'),
    svgUri('<polygon points="16,2 20,11 30,12 22,19 25,29 16,23 7,29 10,19 2,12 12,11" fill="#ffd166"/>'),
    svgUri('<circle cx="16" cy="16" r="4" fill="#ff9f1c"/><circle cx="16" cy="16" r="9" fill="none" stroke="#e5a93c" stroke-width="2.2"/><circle cx="16" cy="16" r="14" fill="none" stroke="#e05656" stroke-width="1.8" stroke-dasharray="4 3"/>'),
    svgUri('<polyline points="5,25 15,8 25,22 28,12" fill="none" stroke="#45b8b0" stroke-width="2.8" stroke-linecap="round"/><circle cx="15" cy="8" r="2.8" fill="#ffd166"/>'),
    svgUri('<g stroke="#7ce8ff" stroke-width="2.3" stroke-linecap="round"><line x1="16" y1="3" x2="16" y2="29"/><line x1="4.7" y1="9.5" x2="27.3" y2="22.5"/><line x1="27.3" y1="9.5" x2="4.7" y2="22.5"/></g>'),
    svgUri('<path d="M16 27S5 19.5 5 12a6 6 0 0111-3.3A6 6 0 0127 12c0 7.5-11 15-11 15z" fill="#59b878"/><path d="M16 11v8M12 15h8" stroke="#14110e" stroke-width="2.4"/>'),
    svgUri('<polygon points="16,2 20,10 29,8 24,16 30,23 21,23 18,30 13,23 4,25 9,17 3,10 12,10" fill="#ff9f1c" stroke="#d94e4e" stroke-width="1.5"/>'),
    svgUri('<circle cx="16" cy="16" r="7" fill="#e5a93c" stroke="#120d0a" stroke-width="2"/><circle cx="16" cy="16" r="3" fill="#66f7ff"/><line x1="6" y1="10" x2="26" y2="10" stroke="#cfd6de" stroke-width="2"/>'),
    svgUri('<path d="M8 7v10a8 8 0 0016 0V7h-4v10a4 4 0 01-8 0V7z" fill="#d94e4e"/><rect x="8" y="6" width="4" height="4" fill="#e0e6ed"/><rect x="20" y="6" width="4" height="4" fill="#e0e6ed"/>')
  ];

  function drawSkinDetail(g, skin, aimAngle) {
    g.save();
    if (skin === 1) {
      g.strokeStyle = "#cfd6de"; g.lineWidth = 2.5;
      g.beginPath(); g.arc(0, 0, 11, -2.5, -0.64); g.stroke();
      g.fillStyle = "#d94e4e"; g.strokeStyle = "#120d0a"; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(-2, -11); g.lineTo(0, -17); g.lineTo(3, -11); g.closePath(); g.fill(); g.stroke();
    } else if (skin === 2) {
      g.fillStyle = "#1c1917"; g.fillRect(-10.5, -5.5, 21, 3.5);
      g.strokeStyle = "#120d0a"; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-10, -4); g.lineTo(-17, -8); g.moveTo(-10, -3); g.lineTo(-16, -1); g.stroke();
    } else if (skin === 3) {
      g.fillStyle = "#f0e6d6"; g.strokeStyle = "#120d0a"; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(-9, -5); g.quadraticCurveTo(-17, -12, -13, -17); g.quadraticCurveTo(-10, -11, -6, -8); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(9, -5); g.quadraticCurveTo(17, -12, 13, -17); g.quadraticCurveTo(10, -11, 6, -8); g.closePath(); g.fill(); g.stroke();
    } else if (skin === 4) {
      g.fillStyle = "#3a285c"; g.strokeStyle = "#120d0a"; g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(-13, -6); g.lineTo(13, -6); g.lineTo(2, -20); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = "#ffd166"; g.beginPath(); g.arc(1, -11, 2, 0, TAU); g.fill();
    } else if (skin === 5) {
      g.strokeStyle = "#120d0a"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(6, -9); g.lineTo(8, -16); g.stroke();
      g.fillStyle = "#66f7ff"; g.beginPath(); g.arc(8, -16, 2.2, 0, TAU); g.fill();
      g.save(); g.rotate(aimAngle);
      g.fillStyle = "#66f7ff"; g.strokeStyle = "#120d0a"; g.lineWidth = 1.2;
      g.fillRect(1, -4.5, 7.5, 9); g.strokeRect(1, -4.5, 7.5, 9);
      g.restore();
    } else if (skin === 6) {
      g.fillStyle = "#ffd166"; g.strokeStyle = "#120d0a"; g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(-8, -8); g.lineTo(-9, -16); g.lineTo(-4, -12); g.lineTo(0, -17); g.lineTo(4, -12); g.lineTo(9, -16); g.lineTo(8, -8);
      g.closePath(); g.fill(); g.stroke();
    } else if (skin === 7) {
      g.fillStyle = "#1d3557"; g.strokeStyle = "#7ce8ff"; g.lineWidth = 1.6;
      g.beginPath(); g.arc(0, -1, 11.8, Math.PI * 0.85, Math.PI * 2.15); g.closePath(); g.fill(); g.stroke();
    } else if (skin === 8) {
      g.fillStyle = "#e5a93c"; g.strokeStyle = "#120d0a"; g.lineWidth = 1.6;
      g.beginPath(); g.arc(0, -2, 11.2, Math.PI, TAU); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = "#ff9f1c"; g.fillRect(-7, -5, 6, 4); g.fillRect(1, -5, 6, 4);
      g.strokeStyle = "#120d0a"; g.strokeRect(-7, -5, 6, 4); g.strokeRect(1, -5, 6, 4);
    } else if (skin === 9) {
      g.fillStyle = "#7a1c28"; g.strokeStyle = "#120d0a"; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-12, -2); g.lineTo(-15, -11); g.lineTo(-6, -7); g.lineTo(6, -7); g.lineTo(15, -11); g.lineTo(12, -2); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = "#fff";
      g.beginPath(); g.moveTo(-3, 4); g.lineTo(-1.5, 8); g.lineTo(0, 4); g.moveTo(0, 4); g.lineTo(1.5, 8); g.lineTo(3, 4); g.fill();
    }
    g.restore();
  }

  var SKIN_CACHE = {};
  function getSkinDataUrl(skinIdx, colIdx) {
    var k = skinIdx + "_" + colIdx;
    if (SKIN_CACHE[k]) return SKIN_CACHE[k];
    var cnv = document.createElement("canvas"); cnv.width = 48; cnv.height = 48;
    var g = cnv.getContext("2d");
    var c = CO[colIdx % 6], cd = CO_DARK[colIdx % 6];
    g.translate(24, 28);
    g.fillStyle = c; g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.fill();
    g.fillStyle = cd; g.beginPath(); g.arc(0, 2, 9.5, 0.2, Math.PI - 0.2); g.fill();
    g.strokeStyle = "#120d0a"; g.lineWidth = 2.4; g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.stroke();
    if (skinIdx !== 5) {
      g.fillStyle = "#f5ebd6"; g.beginPath(); g.arc(3.5, 0, 4.5, 0, TAU); g.fill();
      g.strokeStyle = "#120d0a"; g.lineWidth = 1.5; g.stroke();
    }
    drawSkinDetail(g, skinIdx, 0);
    SKIN_CACHE[k] = cnv.toDataURL();
    return SKIN_CACHE[k];
  }

  var GEM_SPR = null;
  function getGemSprite() {
    if (GEM_SPR) return GEM_SPR;
    GEM_SPR = document.createElement("canvas"); GEM_SPR.width = 16; GEM_SPR.height = 18;
    var g = GEM_SPR.getContext("2d");
    g.fillStyle = "#3fa796"; g.strokeStyle = "#120d0a"; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(8, 2); g.lineTo(13, 9); g.lineTo(8, 16); g.lineTo(3, 9); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#9be8d8"; g.beginPath(); g.moveTo(8, 4); g.lineTo(10.5, 9); g.lineTo(8, 9); g.closePath(); g.fill();
    return GEM_SPR;
  }

  var BG_CACHE = {};
  function createArenaBg(W, H, theme) {
    var tid = theme ? theme.id : 0;
    if (BG_CACHE[tid]) return BG_CACHE[tid];

    var bgColor = (theme && theme.bg) || "#211c18";
    var rgb = (theme && theme.tile) || [38, 33, 29];
    var borderCol = (theme && theme.border) || "#5c4938";
    var accentCol = (theme && theme.accent) || "#e5a93c";
    var riftCol = (theme && theme.rift) || "#ff7b29";

    var bg = document.createElement("canvas");
    bg.width = W;
    bg.height = H;
    var g = bg.getContext("2d");

    // 1. Dalles de pierre taillée du château
    g.fillStyle = bgColor;
    g.fillRect(0, 0, W, H);
    var ts = 64;
    for (var y = 0; y < H; y += ts) {
      var rowShift = ((y / ts) % 2) * (ts / 2);
      for (var x = -ts; x < W + ts; x += ts) {
        var tx = x + rowShift;
        var hash = Math.abs(Math.sin((tx * 12.9898 + y * 78.233 + tid * 37.1) * 0.01) * 43758.5453);
        var v = Math.floor((hash % 1) * 12) - 6;
        g.fillStyle = "rgb(" + Math.max(10, rgb[0] + v) + "," + Math.max(10, rgb[1] + v) + "," + Math.max(10, rgb[2] + v) + ")";
        g.fillRect(tx + 1.5, y + 1.5, ts - 3, ts - 3);

        // Chanfrein supérieur et ombre de joint
        g.fillStyle = "rgba(255,255,255,0.03)";
        g.fillRect(tx + 2, y + 2, ts - 4, 2);
        g.fillStyle = "rgba(0,0,0,0.28)";
        g.fillRect(tx + 2, y + ts - 3, ts - 4, 2);

        // Fissures et dalles brisées aléatoires
        if ((hash % 1) > 0.78) {
          g.strokeStyle = "rgba(8,6,5,0.45)";
          g.lineWidth = 1.4;
          g.beginPath();
          g.moveTo(tx + 12, y + 14);
          g.lineTo(tx + 28, y + 31);
          g.lineTo(tx + 44, y + 26);
          g.stroke();
        }
      }
    }

    // 2. Allées royales pavées menant au sanctuaire central
    g.fillStyle = "rgba(255, 240, 215, 0.025)";
    g.fillRect(W / 2 - 76, 26, 152, H - 52);
    g.fillRect(26, H / 2 - 76, W - 52, 152);

    // 3. Détails narratifs : bannières royales déchirées, grilles de crypte & cercles d'invocation
    var banners = [
      [W / 2 - 125, 44], [W / 2 + 95, 44],
      [W / 2 - 125, H - 96], [W / 2 + 95, H - 96]
    ];
    banners.forEach(function (bn) {
      g.fillStyle = "#5c1d24";
      g.beginPath();
      g.moveTo(bn[0], bn[1]);
      g.lineTo(bn[0] + 30, bn[1]);
      g.lineTo(bn[0] + 26, bn[1] + 48);
      g.lineTo(bn[0] + 15, bn[1] + 36);
      g.lineTo(bn[0] + 4, bn[1] + 52);
      g.closePath();
      g.fill();
      g.strokeStyle = accentCol;
      g.lineWidth = 1.2;
      g.stroke();
    });

    // Grilles des cryptes souterraines
    var grates = [[430, 560], [1170, 560], [800, 230], [800, 890]];
    grates.forEach(function (gr) {
      g.fillStyle = "#0b0908";
      g.fillRect(gr[0] - 22, gr[1] - 22, 44, 44);
      g.strokeStyle = "#3a322b";
      g.lineWidth = 2;
      g.strokeRect(gr[0] - 22, gr[1] - 22, 44, 44);
      for (var k = -14; k <= 14; k += 7) {
        g.beginPath();
        g.moveTo(gr[0] + k, gr[1] - 20);
        g.lineTo(gr[0] + k, gr[1] + 20);
        g.stroke();
      }
    });

    // 4. La Grande Rosace Rituelle fracturée au cœur du château
    var cx = W / 2, cy = H / 2;
    g.save();
    g.fillStyle = "rgba(10, 8, 7, 0.35)";
    g.beginPath(); g.arc(cx, cy, 175, 0, TAU); g.fill();

    g.strokeStyle = accentCol;
    g.globalAlpha = 0.28;
    g.lineWidth = 3;
    g.beginPath(); g.arc(cx, cy, 172, 0, TAU); g.stroke();
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(cx, cy, 148, 0, TAU); g.stroke();
    g.beginPath(); g.arc(cx, cy, 86, 0, TAU); g.stroke();

    // Étoile runique à 8 branches
    for (var i = 0; i < 8; i++) {
      var a1 = (i * TAU) / 8;
      var a2 = ((i + 3) * TAU) / 8;
      g.beginPath();
      g.moveTo(cx + Math.cos(a1) * 148, cy + Math.sin(a1) * 148);
      g.lineTo(cx + Math.cos(a2) * 148, cy + Math.sin(a2) * 148);
      g.stroke();
    }

    // Failles d'invocation irradiant depuis le centre
    g.globalAlpha = 0.45;
    g.strokeStyle = riftCol;
    g.lineWidth = 2.4;
    for (var f = 0; f < 6; f++) {
      var fa = f * (TAU / 6) + 0.35;
      g.beginPath();
      g.moveTo(cx + Math.cos(fa) * 18, cy + Math.sin(fa) * 18);
      g.lineTo(cx + Math.cos(fa + 0.08) * 75, cy + Math.sin(fa + 0.08) * 75);
      g.lineTo(cx + Math.cos(fa - 0.06) * 135, cy + Math.sin(fa - 0.06) * 135);
      g.stroke();
    }
    g.restore();

    // 5. Remparts d'enceinte épais du château (26 px) + créneaux + herse nord brisée
    g.fillStyle = "#161310";
    g.fillRect(0, 0, W, 26);
    g.fillRect(0, H - 26, W, 26);
    g.fillRect(0, 0, 26, H);
    g.fillRect(W - 26, 0, 26, H);

    g.strokeStyle = borderCol;
    g.lineWidth = 2.5;
    g.strokeRect(25, 25, W - 50, H - 50);

    // Créneaux et contreforts le long des remparts
    g.fillStyle = "#2b241e";
    for (var mx = 32; mx < W - 48; mx += 48) {
      g.fillRect(mx, 4, 28, 17);
      g.fillRect(mx, H - 21, 28, 17);
    }
    for (var my = 32; my < H - 48; my += 48) {
      g.fillRect(4, my, 17, 28);
      g.fillRect(W - 21, my, 17, 28);
    }

    // Grande herse brisée au nord (entrée forcée par l'escouade)
    g.fillStyle = "#0b0908";
    g.fillRect(cx - 64, 0, 128, 26);
    g.strokeStyle = "#7a6c5d";
    g.lineWidth = 3;
    for (var bx = cx - 52; bx <= cx + 52; bx += 17) {
      var brokenLen = (bx === cx - 18 || bx === cx - 1) ? 10 : 22;
      g.beginPath();
      g.moveTo(bx, 0);
      g.lineTo(bx, brokenLen);
      g.stroke();
    }

    BG_CACHE[tid] = bg;
    return bg;
  }

  function drawObstacle(ctx, obs, theme, tt) {
    var borderCol = (theme && theme.border) || "#5c4938";
    var accentCol = (theme && theme.accent) || "#e5a93c";
    var riftCol = (theme && theme.rift) || "#ff7b29";

    if (obs.shape === "circle") {
      var x = obs.x, y = obs.y, r = obs.r;
      var h3d = obs.kind === "rune_pillar" ? 20 : 12;

      // Ombre portée
      ctx.fillStyle = "rgba(8, 6, 5, 0.52)";
      ctx.beginPath();
      ctx.ellipse(x + 4, y + r * 0.65, r * 1.12, r * 0.55, 0, 0, TAU);
      ctx.fill();

      // Fût en pierre (relief 2.5D)
      ctx.fillStyle = "#26201b";
      ctx.strokeStyle = "#120d0a";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x, y - h3d * 0.4, r, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Sommet brisé
      ctx.fillStyle = "#3a3129";
      ctx.beginPath();
      ctx.arc(x, y - h3d, r * 0.92, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      if (obs.kind === "rune_pillar") {
        // Rune de confinement fissurée sur le pilier
        ctx.strokeStyle = riftCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y - h3d, r * 0.48, 0.3, Math.PI * 1.65);
        ctx.stroke();
      } else if (obs.kind === "brazier") {
        // Vasque de feu / braises animées
        var flicker = 1 + Math.sin(tt * 11 + x) * 0.14;
        ctx.fillStyle = riftCol;
        ctx.beginPath();
        ctx.arc(x, y - h3d, r * 0.56 * flicker, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffd166";
        ctx.beginPath();
        ctx.arc(x, y - h3d, r * 0.28 * flicker, 0, TAU);
        ctx.fill();
      }
      return;
    }

    // Mur de rempart effondré (rect)
    var rx = obs.x, ry = obs.y, rw = obs.w, rh = obs.h;
    var wallH = 16;

    // Ombre portée
    ctx.fillStyle = "rgba(8, 6, 5, 0.52)";
    ctx.fillRect(rx - 3, ry + 5, rw + 8, rh + 6);

    // Façade avant en pierre
    ctx.fillStyle = "#231d18";
    ctx.strokeStyle = "#120d0a";
    ctx.lineWidth = 2.2;
    ctx.fillRect(rx, ry - wallH, rw, rh + wallH);
    ctx.strokeRect(rx, ry - wallH, rw, rh + wallH);

    // Dessus du rempart avec joints de pierre
    ctx.fillStyle = "#382f27";
    ctx.fillRect(rx + 2, ry - wallH + 2, rw - 4, rh - 2);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rx + 2, ry - wallH + 2, rw - 4, rh - 2);

    // Ornements / créneaux sur le dessus
    ctx.fillStyle = accentCol;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(rx + 8, ry - wallH + 6, rw - 16, 3);
    ctx.globalAlpha = 1;
  }

  return {
    CO: CO, CO_DARK: CO_DARK, EC: EC, ER: ER, BOSS_COLS: BOSS_COLS,
    UP_IMGS: UP_IMGS, drawSkinDetail: drawSkinDetail,
    getSkinDataUrl: getSkinDataUrl, getGemSprite: getGemSprite, createArenaBg: createArenaBg, drawObstacle: drawObstacle
  };
})();