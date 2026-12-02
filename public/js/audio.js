window.SoundFX = (function () {
  var DEFAULT_KEYS = {
    up: "z",
    down: "s",
    left: "q",
    right: "d",
    dash: " ",
    pause: "p",
    reroll: "r",
    tab: "Tab"
  };

  var settings = {
    masterVol: 0.65,
    sfxVol: 0.80,
    musicVol: 0.30,
    shake: true,
    keys: Object.assign({}, DEFAULT_KEYS)
  };

  try {
    var saved = JSON.parse(localStorage.getItem("sq-settings") || "null");
    if (saved) {
      if (typeof saved.masterVol === "number") settings.masterVol = saved.masterVol;
      if (typeof saved.sfxVol === "number") settings.sfxVol = saved.sfxVol;
      if (typeof saved.musicVol === "number") settings.musicVol = saved.musicVol;
      if (typeof saved.shake === "boolean") settings.shake = saved.shake;
      if (saved.keys && typeof saved.keys === "object") {
        settings.keys = Object.assign({}, DEFAULT_KEYS, saved.keys);
      }
    }
  } catch (e) {}

  function saveSettings() {
    try {
      localStorage.setItem("sq-settings", JSON.stringify(settings));
    } catch (e) {}
  }

  function resetKeys() {
    settings.keys = Object.assign({}, DEFAULT_KEYS);
    saveSettings();
  }

  var ctx = null;
  var musicTimer = null;
  var stepIdx = 0;
  var inCombat = false;
  var bossActive = false;
  var activeBossType = -1;
  var currentWave = 1;

  function ensureCtx() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  var activeVoices = 0;
  function playTone(freq, endFreq, dur, type, vol, delay) {
    if (activeVoices >= 12) return;
    var c = ensureCtx();
    if (!c) return;
    var gainVal = vol * settings.sfxVol * settings.masterVol;
    if (gainVal <= 0.002) return;

    activeVoices++;
    var now = c.currentTime + (delay || 0);
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.onended = function () { activeVoices = Math.max(0, activeVoices - 1); };
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  // Thèmes musicaux procéduraux (Menu, Combat par ailes, Boss classiques, Nouveaux Boss, Malakor Final)
  var TRACKS = {
    menu: {
      lead: [110, 130.81, 164.81, 196, 164.81, 130.81, 146.83, 174.61],
      bass: [55, 0, 55, 0, 65.41, 0, 73.42, 0],
      wave: "sine",
      tempo: 420
    },
    combat1: {
      lead: [146.83, 174.61, 220, 174.61, 164.81, 196, 246.94, 196],
      bass: [73.42, 73.42, 87.31, 87.31, 82.41, 82.41, 98.00, 98.00],
      wave: "triangle",
      tempo: 330
    },
    combat2: {
      lead: [130.81, 155.56, 196, 233.08, 196, 155.56, 146.83, 174.61],
      bass: [65.41, 0, 65.41, 77.78, 98.00, 0, 73.42, 87.31],
      wave: "triangle",
      tempo: 300
    },
    bossClassic: {
      lead: [98, 116.54, 146.83, 174.61, 155.56, 130.81, 116.54, 103.83],
      bass: [49, 49, 58.27, 58.27, 65.41, 65.41, 55.00, 51.91],
      wave: "sawtooth",
      tempo: 280
    },
    bossNew: {
      lead: [110, 116.54, 164.81, 174.61, 220, 174.61, 155.56, 130.81],
      bass: [55, 55, 82.41, 55, 87.31, 55, 77.78, 65.41],
      wave: "sawtooth",
      tempo: 255
    },
    bossFinal: {
      // Malakor, l'Archinécromancien (Vague 50)
      lead: [110, 130.81, 164.81, 220, 207.65, 164.81, 130.81, 116.54, 146.83, 174.61, 233.08, 220, 174.61, 146.83, 130.81, 103.83],
      bass: [55, 55, 82.41, 82.41, 51.91, 51.91, 65.41, 58.27, 73.42, 73.42, 87.31, 87.31, 65.41, 65.41, 55, 51.91],
      wave: "sawtooth",
      tempo: 220
    }
  };

  function getActiveTrack() {
    if (!inCombat) return TRACKS.menu;
    if (bossActive) {
      if (activeBossType === 9 || currentWave >= 50) return TRACKS.bossFinal;
      if (activeBossType >= 5) return TRACKS.bossNew;
      return TRACKS.bossClassic;
    }
    var wing = Math.floor((Math.max(1, currentWave) - 1) / 10);
    return (wing % 2 === 0) ? TRACKS.combat1 : TRACKS.combat2;
  }

  var activeTempo = 420;
  function scheduleNextStep() {
    var track = getActiveTrack();
    activeTempo = track.tempo;
    musicTimer = setTimeout(function () {
      var c = ensureCtx();
      if (c && c.state === "running") {
        var mVol = settings.musicVol * settings.masterVol * (inCombat ? (bossActive ? 0.14 : 0.12) : 0.09);
        if (mVol > 0.002) {
          var idx = stepIdx % track.lead.length;
          var f = track.lead[idx];
          var b = track.bass[idx % track.bass.length];
          stepIdx++;

          var now = c.currentTime;
          var dur = (activeTempo / 1000) * 1.05;

          if (f > 0) {
            var osc = c.createOscillator();
            var gain = c.createGain();
            osc.type = track.wave;
            osc.frequency.setValueAtTime(f, now);
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(mVol * (track.wave === "sawtooth" ? 0.55 : 1), now + 0.04);
            gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
            osc.connect(gain);
            gain.connect(c.destination);
            osc.start(now);
            osc.stop(now + dur + 0.02);
          }

          if (b > 0) {
            var bOsc = c.createOscillator();
            var bGain = c.createGain();
            bOsc.type = "triangle";
            bOsc.frequency.setValueAtTime(b, now);
            bGain.gain.setValueAtTime(0.001, now);
            bGain.gain.linearRampToValueAtTime(mVol * 1.15, now + 0.03);
            bGain.gain.exponentialRampToValueAtTime(0.0008, now + dur * 0.95);
            bOsc.connect(bGain);
            bGain.connect(c.destination);
            bOsc.start(now);
            bOsc.stop(now + dur + 0.02);
          }
        }
      }
      scheduleNextStep();
    }, activeTempo);
  }

  function startMusicLoop() {
    if (musicTimer) return;
    scheduleNextStep();
  }

  function unlock() {
    ensureCtx();
    startMusicLoop();
  }

  document.addEventListener("pointerdown", unlock, { passive: true });
  document.addEventListener("keydown", unlock, { passive: true });

  return {
    settings: settings,
    saveSettings: saveSettings,
    resetKeys: resetKeys,
    setCombatState: function (playing, hasBoss, bossType, wave) {
      inCombat = Boolean(playing);
      bossActive = Boolean(hasBoss);
      activeBossType = typeof bossType === "number" ? bossType : -1;
      if (typeof wave === "number") currentWave = wave;
    },
    shoot: function () {
      playTone(520, 190, 0.065, "triangle", 0.14);
    },
    crit: function () {
      playTone(880, 1320, 0.09, "sine", 0.22);
    },
    kill: function (isBoss) {
      if (isBoss) {
        playTone(160, 42, 0.55, "sawtooth", 0.45);
        playTone(240, 60, 0.45, "triangle", 0.35, 0.08);
      } else {
        playTone(230, 85, 0.09, "square", 0.13);
      }
    },
    gem: function () {
      playTone(740, 1180, 0.075, "sine", 0.14);
    },
    dash: function () {
      playTone(280, 620, 0.12, "sine", 0.22);
    },
    hurt: function () {
      playTone(170, 55, 0.22, "sawtooth", 0.34);
    },
    combo: function (isSuper) {
      playTone(440, 660, 0.14, "triangle", 0.28);
      playTone(660, 880, 0.18, "triangle", 0.28, 0.1);
      if (isSuper) playTone(880, 1320, 0.28, "sine", 0.32, 0.2);
    },
    chat: function () {
      playTone(620, 780, 0.06, "sine", 0.12);
    }
  };
})();