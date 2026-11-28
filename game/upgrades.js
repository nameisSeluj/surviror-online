const { UPGRADES, COMBOS, SUPER_COMBOS, RARITIES, PICK_TIMEOUT } = require("./constants");

function rollRarity(lvl) {
  const bonus = Math.min(20, Math.floor(lvl * 0.5));
  const weights = RARITIES.map((r, idx) => {
    if (idx === 0) return Math.max(25, r.weight - bonus);
    if (idx === 1) return r.weight + Math.floor(bonus * 0.5);
    if (idx === 2) return r.weight + Math.floor(bonus * 0.35);
    return r.weight + Math.floor(bonus * 0.15);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return i;
  }
  return 0;
}

function getUpgradeHint(player, uIdx) {
  const inv = player.upgInv || {};
  const combos = player.combos || {};
  const superCombos = player.superCombos || {};
  let fallbackHint = null;

  for (const cmb of COMBOS) {
    if (!cmb.req.includes(uIdx)) continue;
    const other = cmb.req[0] === uIdx ? cmb.req[1] : cmb.req[0];

    if ((inv[other] || 0) > 0) {
      const nextLvl = (combos[cmb.id] || 0) + 1;

      for (const sup of SUPER_COMBOS) {
        if (sup.req.includes(cmb.id) && !superCombos[sup.id]) {
          const otherCmb = sup.req[0] === cmb.id ? sup.req[1] : sup.req[0];
          if ((combos[otherCmb] || 0) >= 1) {
            return { type: "sup", txt: `FUSION : ${sup.name}` };
          }
        }
      }

      if (!fallbackHint || fallbackHint.type === "hint") {
        fallbackHint = { type: "fuse", txt: `COMBO : ${cmb.name} N.${nextLvl}` };
      }
    } else if (!fallbackHint) {
      fallbackHint = { type: "hint", txt: `Synergie : ${UPGRADES[other].short}` };
    }
  }

  return fallbackHint;
}

function offerUpgrades(player, lvl) {
  const inv = player.upgInv || {};
  const pool = UPGRADES.map((_, idx) => {
    let weight = 10;
    for (const cmb of COMBOS) {
      if (!cmb.req.includes(idx)) continue;
      const other = cmb.req[0] === idx ? cmb.req[1] : cmb.req[0];
      if ((inv[other] || 0) > (inv[idx] || 0)) weight += 16;
      else if ((inv[other] || 0) > 0) weight += 6;
    }
    return { idx, weight };
  });

  const picked = [];
  while (picked.length < 3 && pool.length > 0) {
    const totalW = pool.reduce((s, item) => s + item.weight, 0);
    let r = Math.random() * totalW;
    let chosenPos = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) {
        chosenPos = i;
        break;
      }
    }
    picked.push(pool[chosenPos].idx);
    pool.splice(chosenPos, 1);
  }

  player.ch = picked.map(uIdx => {
    const rarIdx = rollRarity(lvl);
    const rar = RARITIES[rarIdx];
    const up = UPGRADES[uIdx];
    const hint = getUpgradeHint(player, uIdx);
    return [uIdx, up.short, up.desc(rar.mult), hint, rarIdx];
  });
  player.pickTimer = PICK_TIMEOUT;
}

function rerollUpgrades(player, lvl) {
  if (!player.ch || player.rerolls <= 0) return false;
  player.rerolls -= 1;
  offerUpgrades(player, lvl);
  return true;
}

function applyUpgrade(room, player, choice) {
  if (!player.upgInv) player.upgInv = {};
  if (!player.combos) player.combos = {};
  if (!player.superCombos) player.superCombos = {};

  const uIdx = choice[0];
  const rarIdx = choice[4] || 0;
  const rar = RARITIES[rarIdx] || RARITIES[0];
  const up = UPGRADES[uIdx];
  if (!up) return;

  up.apply(player.S, rar.mult);
  player.upgInv[uIdx] = (player.upgInv[uIdx] || 0) + 1;

  for (const cmb of COMBOS) {
    if (!cmb.req.includes(uIdx)) continue;
    const c0 = player.upgInv[cmb.req[0]] || 0;
    const c1 = player.upgInv[cmb.req[1]] || 0;
    const targetLvl = Math.min(c0, c1);
    const curLvl = player.combos[cmb.id] || 0;
    if (targetLvl > curLvl) {
      player.combos[cmb.id] = targetLvl;
      cmb.apply(player.S, targetLvl);
      room.ev.push([player.x, player.y, 5, player.i]);
    }
  }

  for (const sup of SUPER_COMBOS) {
    if (player.superCombos[sup.id]) continue;
    if ((player.combos[sup.req[0]] || 0) >= 1 && (player.combos[sup.req[1]] || 0) >= 1) {
      player.superCombos[sup.id] = 1;
      sup.apply(player.S);
      room.ev.push([player.x, player.y, 6, player.i]);
    }
  }
}

module.exports = { offerUpgrades, rerollUpgrades, applyUpgrade };