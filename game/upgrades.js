const { UPGRADES, COMBOS, SUPER_COMBOS, RARITIES, PICK_TIMEOUT } = require("./constants");

const MAX_COMBOS = 2;
const MAX_SUPER_COMBOS = 1;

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

function isComboConsumed(player, cmbId) {
  return Object.keys(player.superCombos).some(sid => {
    const sup = SUPER_COMBOS[sid];
    return sup && sup.req.includes(cmbId);
  });
}

function getUpgradeHint(player, uIdx) {
  const activeComboCount = Object.keys(player.combos).length;
  const hasMaxSuper = Object.keys(player.superCombos).length >= MAX_SUPER_COMBOS;
  const nextUCount = (player.inv[uIdx] || 0) + 1;
  let fallbackHint = null;

  for (const cmb of COMBOS) {
    if (!cmb.req.includes(uIdx)) continue;
    if (isComboConsumed(player, cmb.id)) continue;

    const isUnlocked = Object.prototype.hasOwnProperty.call(player.combos, cmb.id);
    if (!isUnlocked && activeComboCount >= MAX_COMBOS) continue;

    const other = cmb.req[0] === uIdx ? cmb.req[1] : cmb.req[0];
    const otherCount = player.inv[other] || 0;
    const curLvl = player.combos[cmb.id] || 0;
    const targetLvl = Math.min(nextUCount, otherCount);

    // N'affiche le badge que si le combo gagne réellement un niveau
    if (targetLvl > curLvl) {
      if (!hasMaxSuper && targetLvl === 1) {
        for (const sup of SUPER_COMBOS) {
          if (sup.req.includes(cmb.id) && !player.superCombos[sup.id]) {
            const otherCmb = sup.req[0] === cmb.id ? sup.req[1] : sup.req[0];
            if ((player.combos[otherCmb] || 0) >= 1) {
              return { type: "sup", txt: `SUPER-COMBO : ${sup.name}` };
            }
          }
        }
      }

      if (!fallbackHint) {
        fallbackHint = { type: "fuse", txt: `COMBO : ${cmb.name} N.${targetLvl}` };
      }
    }
  }

  return fallbackHint;
}

function offerUpgrades(player, lvl) {
  const pool = UPGRADES.map((_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  player.ch = pool.slice(0, 3).map(uIdx => {
    const rarIdx = rollRarity(lvl);
    const rar = RARITIES[rarIdx] || RARITIES[0];
    const up = UPGRADES[uIdx];
    return [uIdx, up.short, up.desc(rar.mult), getUpgradeHint(player, uIdx), rarIdx];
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
  const uIdx = choice[0];
  const rarIdx = choice[4] || 0;
  const rar = RARITIES[rarIdx] || RARITIES[0];
  const up = UPGRADES[uIdx];
  if (!up) return;

  up.apply(player.S, rar.mult);
  player.inv[uIdx] = (player.inv[uIdx] || 0) + 1;

  let triggeredCombo = null;
  let triggeredSuper = null;

  for (const cmb of COMBOS) {
    if (!cmb.req.includes(uIdx)) continue;
    if (isComboConsumed(player, cmb.id)) continue;

    const isUnlocked = Object.prototype.hasOwnProperty.call(player.combos, cmb.id);
    if (!isUnlocked && Object.keys(player.combos).length >= MAX_COMBOS) continue;

    const c0 = player.inv[cmb.req[0]] || 0;
    const c1 = player.inv[cmb.req[1]] || 0;
    const targetLvl = Math.min(c0, c1);
    const curLvl = player.combos[cmb.id] || 0;

    if (targetLvl > curLvl) {
      player.combos[cmb.id] = targetLvl;
      cmb.apply(player.S, targetLvl);
      triggeredCombo = { id: cmb.id, lvl: targetLvl };
    }
  }

  if (Object.keys(player.superCombos).length < MAX_SUPER_COMBOS) {
    for (const sup of SUPER_COMBOS) {
      if (player.superCombos[sup.id]) continue;
      if ((player.combos[sup.req[0]] || 0) >= 1 && (player.combos[sup.req[1]] || 0) >= 1) {
        player.superCombos[sup.id] = 1;
        sup.apply(player.S);
        // Retire les deux combos consommés par la fusion
        delete player.combos[sup.req[0]];
        delete player.combos[sup.req[1]];
        triggeredSuper = sup;
        break;
      }
    }
  }

  // Priorité au super-combo (rouge), sinon combo (jaune), sinon rien
  if (triggeredSuper) {
    room.ev.push([Math.round(player.x), Math.round(player.y), 6, player.i, triggeredSuper.id]);
  } else if (triggeredCombo) {
    room.ev.push([Math.round(player.x), Math.round(player.y), 5, player.i, triggeredCombo.id, triggeredCombo.lvl]);
  }
}

module.exports = { offerUpgrades, rerollUpgrades, applyUpgrade };