/* Doodle Doom — engine.
   Fixed-timestep sim (60 Hz), canvas doodle renderer, brutal boss fights.
   Modes: solo, local co-op (one keyboard), online co-op (net.js: host sims,
   client sends inputs + renders host snapshots). */
"use strict";

const W = 960, H = 540, FLOOR = 500;
const cvs = document.getElementById("game");
const ctx = cvs.getContext("2d");
const $id = (s) => document.getElementById(s);

/* language switch: reload — progress lives in localStorage, nothing is lost */
document.addEventListener("langchange", () => location.reload());

/* ---------- tiny synth ---------- */
const Sound = {
  ac: null, muted: localStorage.getItem("dd.mute") === "1",
  beep(freq, dur, type, vol) {
    if (this.muted) return;
    try {
      if (!this.ac) this.ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = this.ac.createOscillator(), g = this.ac.createGain();
      o.type = type || "square"; o.frequency.value = freq;
      g.gain.value = vol || 0.04;
      g.gain.exponentialRampToValueAtTime(0.0001, this.ac.currentTime + dur);
      o.connect(g); g.connect(this.ac.destination);
      o.start(); o.stop(this.ac.currentTime + dur);
    } catch { }
  },
  shoot() { this.beep(880, 0.05, "square", 0.015); },
  hurt() { this.beep(160, 0.3, "sawtooth", 0.07); },
  dash() { this.beep(500, 0.1, "sine", 0.05); },
  parry() { this.beep(1200, 0.15, "triangle", 0.07); },
  bossHit() { this.beep(220, 0.04, "square", 0.012); },
  phase() { this.beep(300, 0.4, "sawtooth", 0.06); },
  ko() { this.beep(700, 0.6, "triangle", 0.08); },
  super() { this.beep(90, 0.7, "sawtooth", 0.09); },
  toggle() { this.muted = !this.muted; localStorage.setItem("dd.mute", this.muted ? "1" : "0"); },
};

/* ---------- save ---------- */
const Save = {
  data: (() => { try { return JSON.parse(localStorage.getItem("dd.save") || "{}"); } catch { return {}; } })(),
  write() { localStorage.setItem("dd.save", JSON.stringify(this.data)); },
  cleared(id, expert) { return !!(this.data.clears || {})[id + (expert ? "!" : "")]; },
  grade(id, expert) { return (this.data.grades || {})[id + (expert ? "!" : "")] || ""; },
  record(id, expert, grade) {
    this.data.clears = this.data.clears || {}; this.data.grades = this.data.grades || {};
    const key = id + (expert ? "!" : "");
    this.data.clears[key] = true;
    const order = ["C", "B", "A", "S"];
    if (order.indexOf(grade) > order.indexOf(this.data.grades[key] || "C") || !this.data.grades[key]) this.data.grades[key] = grade;
    this.write();
  },
  allCleared() { return BOSSES.every((b) => this.cleared(b.id, false)); },
};

/* ---------- input ---------- */
const KEY_DEFAULTS = [
  { l: "KeyA", r: "KeyD", u: "KeyW", d: "KeyS", shoot: "KeyF", dash: "KeyG", sup: "KeyH" },
  { l: "ArrowLeft", r: "ArrowRight", u: "ArrowUp", d: "ArrowDown", shoot: "KeyK", dash: "KeyL", sup: "Semicolon" },
];
const GLOBAL_DEFAULTS = { pause: "KeyP", mute: "KeyM" };
const KEYMAP = KEY_DEFAULTS.map((m) => Object.assign({}, m));
const GLOBALKEYS = Object.assign({}, GLOBAL_DEFAULTS);
const BOUND = new Set(); // every bound code, for preventDefault
function refreshBound() {
  BOUND.clear();
  for (const m of KEYMAP) for (const k in m) BOUND.add(m[k]);
  for (const k in GLOBALKEYS) BOUND.add(GLOBALKEYS[k]);
}
(function loadKeys() {
  try {
    const s = JSON.parse(localStorage.getItem("dd.keys") || "null");
    if (s && Array.isArray(s.p)) s.p.forEach((m, i) => {
      if (KEYMAP[i]) for (const k in KEYMAP[i]) if (typeof m[k] === "string") KEYMAP[i][k] = m[k];
    });
    if (s && s.g) for (const k in GLOBALKEYS) if (typeof s.g[k] === "string") GLOBALKEYS[k] = s.g[k];
  } catch { }
  refreshBound();
})();
function saveKeys() {
  localStorage.setItem("dd.keys", JSON.stringify({ p: KEYMAP, g: GLOBALKEYS }));
  refreshBound();
}
const keys = new Set();
window.addEventListener("keydown", (e) => {
  if (e.target && e.target.tagName === "INPUT") return; // don't eat typing (room code)
  if (Rebind.active) { Rebind.capture(e); return; }
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code) || BOUND.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === GLOBALKEYS.mute) Sound.toggle();
  if (e.code === GLOBALKEYS.pause && (G.mode !== "client") && (G.state === "playing" || G.state === "paused")) {
    G.state = G.state === "paused" ? "playing" : "paused";
  }
  if ((G.state === "ko" || G.state === "defeat") && G.mode !== "client") {
    if (e.code === "KeyR") startFight(G.levelIdx, G.expert);
    if (e.code === "Escape" || e.code === "Enter") { exitToLevels(); }
  }
  if (G.state === "playing") {
    // jump buffering on press
    G.players.forEach((p, i) => { if (p.local && e.code === KEYMAP[p.slot].u) p.jumpBuf = 0.12; });
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));

/* ---------- game state ---------- */
const G = {
  mode: "solo",          // solo | local | host | client
  state: "menu",         // menu | intro | playing | paused | ko | defeat
  levelIdx: 0, expert: false, diff: 1,
  players: [], boss: null,
  pb: [], eb: [], hazards: [], fx: [], timers: [],
  time: 0, stateT: 0, shake: 0, hits: 0,
  banner: null,          // {text, sub, life}
  snapshotT: 0, clientSendT: 0,
  end: null,             // {grade, hits}
};

function makePlayer(slot, local) {
  return {
    slot, local, x: 150 + slot * 60, y: FLOOR, vx: 0, vy: 0, w: 26, h: 44,
    hp: G.expert ? 2 : 3, face: 1, up: false, onGround: true, alive: true,
    dashT: 0, dashCd: 0, invT: 0, shootCd: 0, meter: 0, jumpBuf: 0, coyote: 0,
    shooting: false, anim: 0,
  };
}

/* ---------- attack API given to bosses.js ---------- */
const api = {
  W, H, FLOOR,
  rand: Math.random,
  get diff() { return G.diff; },
  after(sec, fn) { G.timers.push({ t: G.time + sec, fn }); },
  spawn(props) {
    G.eb.push(Object.assign({ vx: 0, vy: 0, r: 9, age: 0, ttl: props.ttl || 12, hp: props.hp || 0 }, props));
  },
  beam(x, y, w, h, tel, act) { G.hazards.push({ x, y, w, h, tel, act, age: 0 }); },
  nearestPlayer(x, y) {
    const alive = G.players.filter((p) => p.alive);
    if (!alive.length) return { x: W / 2, y: FLOOR - 20 };
    alive.sort((a, b) => ((a.x - x) ** 2 + (a.y - y) ** 2) - ((b.x - x) ** 2 + (b.y - y) ** 2));
    return { x: alive[0].x, y: alive[0].y - 22 };
  },
  aimed(x, y, speed) {
    const t = this.nearestPlayer(x, y);
    const d = Math.hypot(t.x - x, t.y - y) || 1;
    return { vx: ((t.x - x) / d) * speed, vy: ((t.y - y) / d) * speed };
  },
};

/* ---------- flow ---------- */

function showOverlay(name) {
  ["menu", "levels", "hosting", "controls"].forEach((n) => { $id(n).hidden = n !== name; });
  if (name !== "controls") Rebind.active = null;
}

/* ---------- key binding UI ---------- */
const ACTION_NAMES = [
  ["l", "bind.moveLeft"], ["r", "bind.moveRight"], ["u", "bind.jump"],
  ["shoot", "bind.shoot"], ["dash", "bind.dash"], ["sup", "bind.super"],
];
const GLOBAL_NAMES = [["pause", "bind.pause"], ["mute", "bind.mute"]];

function keyLabel(code) {
  const nice = {
    ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
    Space: "Space", Enter: "Enter", Tab: "Tab", Backspace: "Bksp", CapsLock: "Caps",
    Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backslash: "\\",
    BracketLeft: "[", BracketRight: "]", Backquote: "`", Minus: "-", Equal: "=",
    ShiftLeft: "L-Shift", ShiftRight: "R-Shift", ControlLeft: "L-Ctrl", ControlRight: "R-Ctrl",
    AltLeft: "L-Alt", AltRight: "R-Alt",
  };
  if (nice[code]) return nice[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "Num" + code.slice(6);
  return code;
}

const Rebind = {
  active: null, // {slot, action} | {g: name}
  get(t) { return t.g ? GLOBALKEYS[t.g] : KEYMAP[t.slot][t.action]; },
  set(t, code) { if (t.g) GLOBALKEYS[t.g] = code; else KEYMAP[t.slot][t.action] = code; },
  start(t) {
    this.active = t;
    $id("bind-status").textContent = i18n.t("controls.pressKey");
    renderBinds();
  },
  capture(e) {
    e.preventDefault();
    const t = this.active;
    this.active = null;
    if (e.code !== "Escape") {
      const old = this.get(t);
      // steal: whatever else used this key gets our old key (swap, so nothing goes unbound)
      KEYMAP.forEach((m, i) => {
        for (const k in m) if (m[k] === e.code && !(t.slot === i && t.action === k)) m[k] = old;
      });
      for (const k in GLOBALKEYS) if (GLOBALKEYS[k] === e.code && t.g !== k) GLOBALKEYS[k] = old;
      this.set(t, e.code);
      saveKeys();
    }
    $id("bind-status").textContent = i18n.t("controls.clickToRebind");
    renderBinds();
    updateControlsHint();
  },
};

function renderBinds() {
  const a = Rebind.active;
  const btn = (t, extra) => {
    const listening = a && a.g === t.g && a.slot === t.slot && a.action === t.action;
    return `<button class="kbtn ${listening ? "listening" : ""}" ${extra || ""}
      data-t='${JSON.stringify(t)}'>${listening ? "…" : keyLabel(Rebind.get(t))}</button>`;
  };
  $id("bind-grid").innerHTML =
    `<div></div><div class="bind-head">${i18n.t("bind.p1")}</div><div class="bind-head">${i18n.t("bind.p2")}</div>` +
    ACTION_NAMES.map(([action, label]) =>
      `<div class="bind-action">${i18n.t(label)}</div>${btn({ slot: 0, action })}${btn({ slot: 1, action })}`
    ).join("") +
    GLOBAL_NAMES.map(([g, label]) =>
      `<div class="bind-action">${i18n.t(label)}</div>${btn({ g }, 'style="grid-column: 2 / 4"')}`
    ).join("");
}

$id("bind-grid").addEventListener("click", (e) => {
  const b = e.target.closest(".kbtn");
  if (b) Rebind.start(JSON.parse(b.dataset.t));
});
$id("m-controls").addEventListener("click", () => { renderBinds(); showOverlay("controls"); });
$id("c-back").addEventListener("click", () => showOverlay("menu"));
$id("c-reset").addEventListener("click", () => {
  KEY_DEFAULTS.forEach((m, i) => Object.assign(KEYMAP[i], m));
  Object.assign(GLOBALKEYS, GLOBAL_DEFAULTS);
  saveKeys(); renderBinds(); updateControlsHint();
});

function updateControlsHint() {
  const f = (m) => `${keyLabel(m.l)}/${keyLabel(m.r)} ${i18n.t("hint.move")} · ${keyLabel(m.u)} ${i18n.t("hint.jump")} · ` +
    `${keyLabel(m.shoot)} ${i18n.t("hint.shoot")} · ${keyLabel(m.dash)} ${i18n.t("hint.dash")} · ${keyLabel(m.sup)} ${i18n.t("hint.super")}`;
  $id("controls-hint").innerHTML =
    `<strong>P1:</strong> ${f(KEYMAP[0])} <span class="sep">|</span> <strong>P2:</strong> ${f(KEYMAP[1])}` +
    `<br>${i18n.t("hint.pinkTip")} · ` +
    `${keyLabel(GLOBALKEYS.pause)} ${i18n.t("hint.pause")} · ${keyLabel(GLOBALKEYS.mute)} ${i18n.t("hint.mute")}`;
}
updateControlsHint();

function renderLevelGrid() {
  const grid = $id("level-grid");
  const isClient = G.mode === "client";
  grid.innerHTML = BOSSES.map((b, i) => {
    const unlocked = i === 0 || Save.cleared(BOSSES[i - 1].id, false);
    const grade = Save.grade(b.id, false);
    const xgrade = Save.grade(b.id, true);
    return `<button class="level-card ${unlocked ? "" : "locked"}" data-i="${i}" ${(!unlocked || isClient) ? "disabled" : ""}>
      <div class="lv-emoji">${unlocked ? b.emoji : "🔒"}</div>
      <div class="lv-name">${i + 1}. ${i18n.t("boss." + b.id + ".name")}</div>
      <div class="lv-grade">${grade}${xgrade ? " 💀" + xgrade : ""}</div>
    </button>`;
  }).join("");
  $id("expert-wrap").hidden = !Save.allCleared();
  $id("levels-status").textContent = isClient ? i18n.t("levels.clientStatus") : "";
  $id("levels-title").textContent = isClient ? i18n.t("levels.waitingHost") : i18n.t("levels.title");
}

$id("level-grid").addEventListener("click", (e) => {
  const card = e.target.closest(".level-card");
  if (!card || card.disabled) return;
  const i = Number(card.dataset.i);
  const expert = $id("expert-box").checked && !$id("expert-wrap").hidden;
  if (G.mode === "host" && window.NET) NET.send({ t: "go", level: i, expert });
  startFight(i, expert);
});

$id("m-solo").addEventListener("click", () => { G.mode = "solo"; enterLevels(); });
$id("m-local").addEventListener("click", () => { G.mode = "local"; enterLevels(); });
$id("l-back").addEventListener("click", () => {
  if (window.NET) NET.leave();
  G.mode = "solo"; showOverlay("menu");
});

function enterLevels() { renderLevelGrid(); showOverlay("levels"); }

function exitToLevels() {
  G.state = "menu";
  if (G.mode === "host" && window.NET) NET.send({ t: "menu" });
  enterLevels();
}

function startFight(levelIdx, expert) {
  const def = BOSSES[levelIdx];
  G.levelIdx = levelIdx; G.expert = !!expert;
  G.diff = 1 + levelIdx * 0.04 + (expert ? 0.3 : 0);
  const nPlayers = (G.mode === "solo") ? 1 : 2;
  G.players = [];
  G.players.push(makePlayer(0, G.mode !== "client"));
  if (nPlayers === 2) G.players.push(makePlayer(1, G.mode !== "host" && G.mode !== "solo" ? G.mode === "client" : false));
  // slot ownership: host controls slot0, client controls slot1; local co-op controls both
  if (G.mode === "local") G.players.forEach((p) => { p.local = true; });
  if (G.mode === "host") { G.players[0].local = true; if (G.players[1]) G.players[1].local = false; }
  if (G.mode === "client") { G.players[0].local = false; if (G.players[1]) G.players[1].local = true; }

  G.boss = {
    def, x: W + 100, y: def.move.y || 260, vx: 0, vy: 0,
    hp: Math.round(def.hp * (nPlayers === 2 ? 1.55 : 1) * (expert ? 1.15 : 1)),
    maxHp: 0, phase: 0, atkIdx: 0, atkT: 1.2, stun: 0, moveT: 0, hopT: 0, tpIdx: 0, tpT: def.move.stay || 0,
    onGround: !!def.move.onGround, flash: 0,
  };
  G.boss.maxHp = G.boss.hp;
  G.pb = []; G.eb = []; G.hazards = []; G.fx = []; G.timers = [];
  G.time = 0; G.stateT = 0; G.shake = 0; G.hits = 0; G.end = null;
  G.state = "intro";
  G.banner = { text: i18n.t("banner.ready"), sub: i18n.t("boss." + def.id + ".name") + " — " + i18n.t("boss." + def.id + ".sub"), life: 2.4 };
  showOverlay(null);
}

/* ---------- update ---------- */

function updatePlayer(p, dt) {
  if (!p.alive) return;
  const km = KEYMAP[p.slot];
  if (p.local) {
    const l = keys.has(km.l), r = keys.has(km.r);
    p.up = keys.has(km.u);
    p.shooting = keys.has(km.shoot);
    const move = (r ? 1 : 0) - (l ? 1 : 0);
    if (p.dashT <= 0) {
      p.vx = move * 340;
      if (move) p.face = move;
    }
    p.jumpBuf -= dt;
    if (p.jumpBuf > 0 && (p.onGround || p.coyote > 0)) {
      p.vy = -790; p.onGround = false; p.jumpBuf = 0; p.coyote = 0;
    }
    if (keys.has(km.dash) && p.dashCd <= 0 && p.dashT <= 0) {
      p.dashT = 0.18; p.dashCd = 0.85; p.vx = p.face * 720; p.vy = 0; Sound.dash();
    }
    if (keys.has(km.sup) && p.meter >= 100 && G.state === "playing") {
      p.meter = 0; doSuper(p);
    }
  }
  p.dashCd -= dt; p.invT -= dt; p.shootCd -= dt; p.coyote -= dt; p.anim += dt * (Math.abs(p.vx) > 10 ? 10 : 2);
  if (p.dashT > 0) { p.dashT -= dt; p.vy = 0; }
  else p.vy += 2350 * dt;

  p.x += p.vx * dt; p.y += p.vy * dt;
  p.x = Math.max(16, Math.min(W - 16, p.x));

  // floor + one-way platforms
  const wasGround = p.onGround;
  p.onGround = false;
  if (p.y >= FLOOR) { p.y = FLOOR; p.vy = 0; p.onGround = true; }
  else if (p.vy >= 0) {
    for (const pl of G.boss.def.platforms) {
      if (p.x > pl.x - 8 && p.x < pl.x + pl.w + 8 && p.y >= pl.y && p.y - p.vy * dt <= pl.y + 14) {
        p.y = pl.y; p.vy = 0; p.onGround = true; break;
      }
    }
  }
  if (wasGround && !p.onGround) p.coyote = 0.1;

  // shooting
  if (p.shooting && p.shootCd <= 0 && p.dashT <= 0 && G.state === "playing") {
    p.shootCd = 0.133;
    const up = p.up && !p.onGround || p.up; // hold up to aim up
    G.pb.push({
      x: p.x + (up ? 0 : p.face * 20), y: p.y - (up ? 40 : 26),
      vx: up ? 0 : p.face * 780, vy: up ? -780 : 0, r: 5, owner: p.slot,
    });
    Sound.shoot();
  }
}

function doSuper(p) {
  Sound.super();
  G.shake = 0.5;
  p.invT = Math.max(p.invT, 1.2);
  if (G.boss && G.boss.hp > 0) damageBoss(45);
  G.eb = G.eb.filter((b) => b.type === "pink"); // wipe bullets & minions
  G.fx.push({ type: "superflash", x: p.x, y: p.y - 22, age: 0, ttl: 0.5 });
}

function hurtPlayer(p) {
  if (p.invT > 0 || p.dashT > 0 || !p.alive || G.state !== "playing") return;
  p.hp--; p.invT = 1.15; G.hits++; Sound.hurt(); G.shake = Math.max(G.shake, 0.3);
  if (p.hp <= 0) {
    p.alive = false;
    G.fx.push({ type: "ghost", x: p.x, y: p.y - 20, age: 0, ttl: 2 });
    if (!G.players.some((q) => q.alive)) {
      G.state = "defeat"; G.stateT = 0;
      G.banner = { text: i18n.t("banner.erased"), sub: i18n.t("banner.retryHint"), life: 99 };
      if (G.mode === "client") G.banner.sub = i18n.t("banner.hostFate");
    }
  }
}

function damageBoss(amount) {
  const b = G.boss;
  if (!b || b.hp <= 0 || G.state !== "playing") return;
  b.hp -= amount; b.flash = 0.08;
  if (b.hp <= 0) {
    b.hp = 0;
    G.state = "ko"; G.stateT = 0; Sound.ko(); G.shake = 0.6;
    G.eb = []; G.hazards = []; G.timers = [];
    const grade = G.hits === 0 ? "S" : G.hits <= 2 ? "A" : G.hits <= 5 ? "B" : "C";
    G.end = { grade, hits: G.hits };
    if (G.mode !== "client") Save.record(b.def.id, G.expert, grade);
    G.banner = { text: i18n.t("banner.knockout"), sub: i18n.t("banner.grade") + grade + i18n.t("banner.replayHint"), life: 99 };
    if (G.mode === "client") G.banner.sub = i18n.t("banner.grade") + grade + i18n.t("banner.waitingHostSub");
    return;
  }
  // phase transitions
  const phases = b.def.phases;
  const frac = b.hp / b.maxHp;
  if (b.phase < phases.length - 1 && frac <= phases[b.phase].until) {
    b.phase++; b.stun = 1.0; b.atkIdx = 0; b.atkT = 1.2;
    G.timers = []; G.hazards = [];
    Sound.phase(); G.shake = Math.max(G.shake, 0.35);
    G.banner = { text: "!!", sub: "", life: 0.8 };
  }
}

function updateBoss(dt) {
  const b = G.boss, m = b.def.move;
  b.moveT += dt; b.flash -= dt;
  if (G.state === "intro") {
    const tx = m.x || m.cx || (m.minX !== undefined ? (m.minX + m.maxX) / 2 : 760);
    b.x += (tx - b.x) * dt * 2;
    if (m.style === "pace" || m.style === "hop") b.y = FLOOR - b.def.r + 6;
    return;
  }

  // movement
  if (m.style === "hover") {
    b.x += ((m.x) - b.x) * dt * 1.5;
    b.y = (m.y || 240) + Math.sin(b.moveT * 1.6) * (m.bob || 28);
  } else if (m.style === "pace") {
    if (!b.dir) b.dir = -1;
    b.x += b.dir * m.speed * dt;
    if (b.x < m.minX) { b.x = m.minX; b.dir = 1; if (m.stomp) G.shake = Math.max(G.shake, 0.15); }
    if (b.x > m.maxX) { b.x = m.maxX; b.dir = -1; if (m.stomp) G.shake = Math.max(G.shake, 0.15); }
    b.y = FLOOR - b.def.r + 6;
  } else if (m.style === "fly8") {
    b.x = m.cx + Math.sin(b.moveT * m.speed) * m.rx;
    b.y = m.cy + Math.sin(b.moveT * m.speed * 2) * m.ry * 0.6;
  } else if (m.style === "hop") {
    b.vy += 2000 * dt; b.y += b.vy * dt; b.x += b.vx * dt;
    if (b.y >= FLOOR - b.def.r + 6) {
      b.y = FLOOR - b.def.r + 6; b.vy = 0; b.vx = 0; b.onGround = true;
      b.hopT -= dt;
      if (b.hopT <= 0) {
        b.hopT = 1.5 + Math.random();
        const target = m.minX + Math.random() * (m.maxX - m.minX);
        b.vx = (target - b.x) * 0.9; b.vy = -(m.hopV || 600); b.onGround = false;
        G.shake = Math.max(G.shake, 0.12);
      }
    }
  } else if (m.style === "teleport") {
    b.tpT -= dt;
    if (b.tpT <= 0) {
      b.tpIdx = (b.tpIdx + 1) % m.spots.length;
      G.fx.push({ type: "poof", x: b.x, y: b.y, age: 0, ttl: 0.4 });
      [b.x, b.y] = m.spots[b.tpIdx];
      G.fx.push({ type: "poof", x: b.x, y: b.y, age: 0, ttl: 0.4 });
      b.tpT = m.stay;
    }
  }

  // attacks
  if (G.state !== "playing") return;
  if (b.stun > 0) { b.stun -= dt; return; }
  b.atkT -= dt;
  if (b.atkT <= 0) {
    const phase = b.def.phases[b.phase];
    const [name, params] = phase.attacks[b.atkIdx % phase.attacks.length];
    b.atkIdx++;
    if (ATTACKS[name]) ATTACKS[name](api, b, params || {});
    const [lo, hi] = phase.interval;
    b.atkT = (lo + Math.random() * (hi - lo)) / Math.sqrt(G.diff);
  }
}

function updateBullets(dt) {
  // player bullets
  for (const bl of G.pb) { bl.x += bl.vx * dt; bl.y += bl.vy * dt; }
  G.pb = G.pb.filter((bl) => {
    if (bl.x < -20 || bl.x > W + 20 || bl.y < -20 || bl.y > H + 20) return false;
    // vs minions
    for (const e of G.eb) {
      if (e.type === "chaser" && Math.hypot(e.x - bl.x, e.y - bl.y) < e.r + bl.r) {
        e.hp--; if (e.hp <= 0) { e.dead = true; G.fx.push({ type: "poof", x: e.x, y: e.y, age: 0, ttl: 0.3 }); }
        return false;
      }
    }
    // vs boss
    const b = G.boss;
    if (b.hp > 0 && Math.hypot(b.x - bl.x, b.y - bl.y) < b.def.r + bl.r) {
      Sound.bossHit();
      damageBoss(1);
      const owner = G.players[bl.owner];
      if (owner) owner.meter = Math.min(100, owner.meter + 1.6);
      G.fx.push({ type: "hit", x: bl.x, y: bl.y, age: 0, ttl: 0.15 });
      return false;
    }
    return true;
  });

  // enemy bullets & minions
  for (const e of G.eb) {
    e.age += dt;
    if (e.type === "homing") {
      const t = api.nearestPlayer(e.x, e.y);
      const a = Math.atan2(t.y - e.y, t.x - e.x);
      const cur = Math.atan2(e.vy, e.vx);
      let d = a - cur; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      const turn = 2.6 * dt;
      const na = cur + Math.max(-turn, Math.min(turn, d));
      e.vx = Math.cos(na) * e.speed; e.vy = Math.sin(na) * e.speed;
    } else if (e.type === "bouncer") {
      e.vy += 1500 * dt;
      if (e.y > FLOOR - e.r) { e.y = FLOOR - e.r; e.vy = -Math.abs(e.vy) * 0.95; }
      if (e.x < e.r) { e.x = e.r; e.vx = Math.abs(e.vx); }
      if (e.x > W - e.r) { e.x = W - e.r; e.vx = -Math.abs(e.vx); }
    } else if (e.type === "chaser") {
      const t = api.nearestPlayer(e.x, e.y);
      if (e.fly) {
        e.vx = Math.sign(t.x - e.x) * e.speed; e.vy = Math.sign(t.y - e.y) * e.speed * 0.7 + Math.sin(e.age * 6) * 40;
      } else {
        e.vx = Math.sign(t.x - e.x) * e.speed;
        e.vy += 2000 * dt;
        if (e.y > FLOOR - e.r) { e.y = FLOOR - e.r; e.vy = 0; }
      }
    } else if (e.type === "pink") {
      e.vy = Math.sin(e.age * 3) * 50;
    }
    e.x += e.vx * dt; e.y += e.vy * dt;
  }
  G.eb = G.eb.filter((e) =>
    !e.dead && e.age < e.ttl &&
    e.x > -60 && e.x < W + 60 && e.y > -80 && e.y < H + 60);

  // hazards (beams)
  for (const hz of G.hazards) hz.age += dt;
  G.hazards = G.hazards.filter((hz) => hz.age < hz.tel + hz.act);
}

function collidePlayers() {
  for (const p of G.players) {
    if (!p.alive) continue;
    const px = p.x, py = p.y - p.h / 2, hw = p.w / 2 - 4, hh = p.h / 2 - 4;
    // enemy bullets
    for (const e of G.eb) {
      const hit = Math.abs(e.x - px) < hw + e.r && Math.abs(e.y - py) < hh + e.r;
      if (!hit) continue;
      if (e.type === "pink") {
        if (p.dashT > 0) {
          e.dead = true; p.meter = Math.min(100, p.meter + 34); Sound.parry();
          G.fx.push({ type: "parry", x: e.x, y: e.y, age: 0, ttl: 0.3 });
        }
        continue; // pink never hurts
      }
      hurtPlayer(p);
      if (e.type !== "chaser" && e.type !== "wave") e.dead = true;
    }
    // beams
    for (const hz of G.hazards) {
      if (hz.age < hz.tel) continue;
      if (px + hw > hz.x && px - hw < hz.x + hz.w && py + hh > hz.y && py - hh < hz.y + hz.h) hurtPlayer(p);
    }
    // boss body
    const b = G.boss;
    if (b.hp > 0 && Math.hypot(b.x - px, b.y - py) < b.def.r + Math.min(hw, hh) + 6) hurtPlayer(p);
  }
  G.eb = G.eb.filter((e) => !e.dead);
}

function update(dt) {
  G.time += dt;
  if (G.banner) { G.banner.life -= dt; if (G.banner.life <= 0) G.banner = null; }
  G.shake = Math.max(0, G.shake - dt * 1.6);
  for (const f of G.fx) f.age += dt;
  G.fx = G.fx.filter((f) => f.age < f.ttl);

  if (G.state === "menu" || G.state === "paused") return;

  if (G.mode === "client") { clientUpdate(dt); return; }

  if (G.state === "intro") {
    G.stateT += dt;
    if (G.stateT > 1.4 && G.banner && G.banner.text === i18n.t("banner.ready")) G.banner = { text: i18n.t("banner.go"), sub: "", life: 0.6 };
    if (G.stateT > 2.0) { G.state = "playing"; }
  }

  // timers
  G.timers = G.timers.filter((tm) => {
    if (G.time >= tm.t) { try { tm.fn(); } catch { } return false; }
    return true;
  });

  for (const p of G.players) updatePlayer(p, dt);
  if (G.state === "playing" || G.state === "intro") updateBoss(dt);
  if (G.state === "playing") { updateBullets(dt); collidePlayers(); }
  if (G.state === "ko") {
    G.stateT += dt;
    G.boss.y += 60 * dt; // sink dramatically
  }

  if (G.mode === "host" && window.NET) {
    G.snapshotT -= dt;
    if (G.snapshotT <= 0) { G.snapshotT = 0.05; NET.send(makeSnapshot()); }
  }
}

/* ---------- online co-op glue ---------- */

function makeSnapshot() {
  return {
    t: "s", st: G.state, time: Math.round(G.time * 100) / 100, shake: G.shake,
    boss: { x: Math.round(G.boss.x), y: Math.round(G.boss.y), hp: G.boss.hp, max: G.boss.maxHp, ph: G.boss.phase, fl: G.boss.flash > 0 ? 1 : 0 },
    pl: G.players.map((p) => [Math.round(p.x), Math.round(p.y), p.face, p.hp, p.alive ? 1 : 0, Math.round(p.invT * 100), p.dashT > 0 ? 1 : 0, Math.round(p.meter)]),
    pb: G.pb.map((b) => [Math.round(b.x), Math.round(b.y), Math.round(b.vx), Math.round(b.vy)]),
    eb: G.eb.map((e) => [e.type, Math.round(e.x), Math.round(e.y), Math.round(e.vx), Math.round(e.vy), e.r]),
    hz: G.hazards.map((h) => [h.x, h.y, h.w, h.h, Math.round((h.tel - h.age) * 100) / 100]),
    ban: G.banner ? { text: G.banner.text, sub: G.banner.sub, life: G.banner.life } : null,
  };
}

function applySnapshot(s) {
  G.state = s.st; G.shake = s.shake;
  G.boss.x = s.boss.x; G.boss.y = s.boss.y; G.boss.hp = s.boss.hp; G.boss.maxHp = s.boss.max;
  G.boss.phase = s.boss.ph; G.boss.flash = s.boss.fl ? 0.08 : 0;
  s.pl.forEach((a, i) => {
    const p = G.players[i];
    if (!p) return;
    const [x, y, face, hp, alive, inv, dash, meter] = a;
    p.hp = hp; p.alive = !!alive; p.invT = inv / 100; p.meter = meter;
    if (!p.local) { p.x = x; p.y = y; p.face = face; p.dashT = dash ? 0.1 : 0; }
  });
  G.pb = s.pb.map(([x, y, vx, vy]) => ({ x, y, vx, vy, r: 5, owner: 0 }));
  G.eb = s.eb.map(([type, x, y, vx, vy, r]) => ({ type, x, y, vx, vy, r, age: 0, ttl: 99 }));
  G.hazards = s.hz.map(([x, y, w, h, tel]) => ({ x, y, w, h, tel: Math.max(0, tel), act: 0.6, age: 0 }));
  if (s.ban) G.banner = s.ban;
}

function clientUpdate(dt) {
  // local player moves locally for responsiveness; host is authoritative for damage
  const p = G.players[1];
  if (p) {
    updatePlayer(p, dt);
    G.clientSendT -= dt;
    if (G.clientSendT <= 0 && window.NET) {
      G.clientSendT = 1 / 30;
      NET.send({ t: "i", x: Math.round(p.x), y: Math.round(p.y), f: p.face, s: p.shooting ? 1 : 0, u: p.up ? 1 : 0, d: p.dashT > 0 ? 1 : 0, sup: (keys.has(KEYMAP[1].sup) && p.meter >= 100) ? 1 : 0 });
    }
  }
  // dead-reckon world between snapshots
  for (const bl of G.pb) { bl.x += bl.vx * dt; bl.y += bl.vy * dt; }
  for (const e of G.eb) { e.x += e.vx * dt; e.y += e.vy * dt; }
  for (const hz of G.hazards) hz.age += dt;
}

/* host applies the client's reported input/pos to the puppet player (slot 1) */
function hostApplyRemote(msg) {
  const p = G.players[1];
  if (!p) return;
  p.x = msg.x; p.y = msg.y; p.face = msg.f; p.up = !!msg.u;
  p.shooting = !!msg.s; p.dashT = msg.d ? 0.1 : 0;
  if (msg.sup && p.meter >= 100) { p.meter = 0; doSuper(p); }
  // puppet shooting uses the same cadence as local players via updatePlayer's shoot block:
  // updatePlayer runs for non-local players too for cooldowns/gravity-free bookkeeping.
}

/* expose for net.js */
window.DD = {
  G, startFight, exitToLevels, hostApplyRemote, applySnapshot, renderLevelGrid, enterLevels, showOverlay,
};

/* ---------- rendering ---------- */

function wob(seed, amp) { return Math.sin(G.time * 6 + seed * 12.9) * (amp || 2.4); }

function ink(lw) { ctx.strokeStyle = "#2b2a33"; ctx.lineWidth = lw || 3.2; ctx.lineJoin = "round"; ctx.lineCap = "round"; }

function blob(x, y, r, seed, points) {
  const n = points || 9;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * 2 * i) / n;
    const rr = r + wob(seed + i, r * 0.07);
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function eyes(x, y, spread, angry, dead) {
  ink(3);
  if (dead) {
    for (const dx of [-spread, spread]) {
      ctx.beginPath();
      ctx.moveTo(x + dx - 6, y - 6); ctx.lineTo(x + dx + 6, y + 6);
      ctx.moveTo(x + dx + 6, y - 6); ctx.lineTo(x + dx - 6, y + 6);
      ctx.stroke();
    }
    return;
  }
  ctx.fillStyle = "#2b2a33";
  for (const dx of [-spread, spread]) {
    ctx.beginPath(); ctx.arc(x + dx, y, 5, 0, 7); ctx.fill();
  }
  if (angry) {
    ctx.beginPath();
    ctx.moveTo(x - spread - 9, y - 13); ctx.lineTo(x - spread + 7, y - 7);
    ctx.moveTo(x + spread + 9, y - 13); ctx.lineTo(x + spread - 7, y - 7);
    ctx.stroke();
  }
}

function paper() {
  ctx.fillStyle = "#f7f4e9"; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(74,108,212,.16)"; ctx.lineWidth = 1;
  for (let y = 40; y < H; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.strokeStyle = "rgba(224,71,91,.2)";
  ctx.beginPath(); ctx.moveTo(56, 0); ctx.lineTo(56, H); ctx.stroke();
  // floor
  ink(4);
  ctx.beginPath();
  for (let x = 0; x <= W; x += 40) {
    const y = FLOOR + 12 + wob(x, 1.5);
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawPlatforms() {
  for (const pl of G.boss.def.platforms) {
    ink(4);
    ctx.beginPath();
    ctx.moveTo(pl.x, pl.y + wob(pl.x, 1.5));
    ctx.lineTo(pl.x + pl.w, pl.y + wob(pl.x + 7, 1.5));
    ctx.stroke();
    ctx.strokeStyle = "rgba(43,42,51,.35)"; ctx.lineWidth = 2;
    for (let x = pl.x + 8; x < pl.x + pl.w; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, pl.y + 3); ctx.lineTo(x - 6, pl.y + 10); ctx.stroke();
    }
  }
}

function drawPlayer(p) {
  if (!p.alive) return;
  if (p.invT > 0 && Math.floor(G.time * 14) % 2 === 0) return; // blink
  const x = p.x, y = p.y;
  const col = p.slot === 0 ? "#4a6cd4" : "#e0475b";
  ctx.save();
  if (p.dashT > 0) { ctx.globalAlpha = 0.85; }
  // legs
  ink(3.4);
  const step = Math.sin(p.anim * 2.2) * (p.onGround && Math.abs(p.vx) > 10 ? 7 : 0);
  ctx.beginPath();
  ctx.moveTo(x, y - 18); ctx.lineTo(x - 6 + step, y);
  ctx.moveTo(x, y - 18); ctx.lineTo(x + 6 - step, y);
  ctx.stroke();
  // body
  ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x, y - 32); ctx.stroke();
  // arm + peashooter
  const aimUp = p.up;
  ctx.beginPath();
  ctx.moveTo(x, y - 28);
  ctx.lineTo(x + (aimUp ? 3 * p.face : 14 * p.face), y - 28 - (aimUp ? 14 : 0));
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.fillRect(x + (aimUp ? p.face * 3 - 4 : (p.face === 1 ? 12 : -20)), y - (aimUp ? 50 : 33), 8, 10);
  // head
  ctx.fillStyle = "#fff";
  blob(x, y - 41, 10.5, p.slot * 5 + 3, 8); ctx.fill(); ink(3.2); ctx.stroke();
  // cap
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(x, y - 45, 9, Math.PI, 0); ctx.fill();
  ctx.fillRect(x, y - 47, p.face * 13, 4);
  // face
  ctx.fillStyle = "#2b2a33";
  ctx.beginPath(); ctx.arc(x + p.face * 4, y - 41, 2, 0, 7); ctx.fill();
  ctx.restore();
}

/* per-boss doodle drawings */
const BOSS_DRAW = {
  blotto(b) {
    ctx.fillStyle = b.def.color; blob(b.x, b.y, b.def.r, 1, 11); ctx.fill(); ink(4); ctx.stroke();
    ctx.fillStyle = b.def.color;
    blob(b.x - b.def.r * 0.6, b.y + b.def.r * 0.7, 12, 4, 7); ctx.fill();
    ctx.fillStyle = "#fff";
    for (const dx of [-16, 16]) { ctx.beginPath(); ctx.arc(b.x + dx, b.y - 8, 9, 0, 7); ctx.fill(); }
    eyes(b.x, b.y - 8, 16, b.phase > 0, b.hp <= 0);
  },
  kettle(b) {
    ctx.fillStyle = b.def.color;
    blob(b.x, b.y, b.def.r, 2, 10); ctx.fill(); ink(4); ctx.stroke();
    // spout + lid
    ctx.beginPath(); ctx.moveTo(b.x - b.def.r, b.y - 6); ctx.quadraticCurveTo(b.x - b.def.r - 26, b.y - 18, b.x - b.def.r - 18, b.y - 34); ctx.stroke();
    ctx.beginPath(); ctx.arc(b.x, b.y - b.def.r - 4, 10, 0, 7); ctx.fillStyle = b.def.color; ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fff";
    for (const dx of [-17, 17]) { ctx.beginPath(); ctx.arc(b.x + dx, b.y - 10, 9, 0, 7); ctx.fill(); }
    eyes(b.x, b.y - 10, 17, b.phase > 0, b.hp <= 0);
    // glasses
    ink(2.5); ctx.beginPath(); ctx.arc(b.x - 17, b.y - 10, 12, 0, 7); ctx.arc(b.x + 17, b.y - 10, 12, 0, 7); ctx.stroke();
  },
  wobble(b) {
    ctx.fillStyle = b.def.color; blob(b.x, b.y, b.def.r, 3, 9); ctx.fill(); ink(4); ctx.stroke();
    // witch hat
    ctx.fillStyle = "#2b2a33";
    ctx.beginPath(); ctx.moveTo(b.x - 34, b.y - b.def.r + 8); ctx.lineTo(b.x + 34, b.y - b.def.r + 8);
    ctx.lineTo(b.x + 8, b.y - b.def.r - 34 + wob(9, 4)); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fff";
    for (const dx of [-15, 15]) { ctx.beginPath(); ctx.arc(b.x + dx, b.y + 2, 8, 0, 7); ctx.fill(); }
    eyes(b.x, b.y + 2, 15, b.phase > 0, b.hp <= 0);
  },
  sharky(b) {
    ctx.fillStyle = b.def.color;
    ctx.beginPath(); ctx.ellipse(b.x, b.y, b.def.r * 1.25, b.def.r * 0.8, 0, 0, 7); ctx.fill(); ink(4); ctx.stroke();
    // fin
    ctx.beginPath(); ctx.moveTo(b.x - 10, b.y - b.def.r * 0.75); ctx.lineTo(b.x + 16, b.y - b.def.r * 0.75);
    ctx.lineTo(b.x + 2, b.y - b.def.r * 0.75 - 28 + wob(2, 3)); ctx.closePath(); ctx.fillStyle = b.def.color; ctx.fill(); ctx.stroke();
    // teeth
    ctx.fillStyle = "#fff"; const dir = b.dir || -1;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const tx = b.x + dir * (b.def.r * 0.5 + i * 12);
      ctx.moveTo(tx, b.y + 14); ctx.lineTo(tx + 6, b.y + 26); ctx.lineTo(tx + 12, b.y + 14);
    }
    ctx.fill();
    eyes(b.x + dir * 20, b.y - 14, 8, b.phase > 0, b.hp <= 0);
  },
  dragon(b) {
    // wings
    const flap = Math.sin(G.time * 8) * 14;
    ctx.fillStyle = b.def.color;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(b.x + s * 16, b.y - 10);
      ctx.lineTo(b.x + s * (b.def.r + 42), b.y - 34 - flap * s * 0 - flap);
      ctx.lineTo(b.x + s * 30, b.y + 14);
      ctx.closePath(); ctx.fill(); ink(3.5); ctx.stroke();
    }
    ctx.fillStyle = b.def.color; blob(b.x, b.y, b.def.r, 5, 10); ctx.fill(); ink(4); ctx.stroke();
    // snout
    ctx.fillStyle = b.def.color;
    ctx.fillRect(b.x - b.def.r - 18, b.y + 2, 26, 16); ctx.strokeRect(b.x - b.def.r - 18, b.y + 2, 26, 16);
    ctx.fillStyle = "#fff";
    for (const dx of [-14, 14]) { ctx.beginPath(); ctx.arc(b.x + dx, b.y - 12, 8, 0, 7); ctx.fill(); }
    eyes(b.x, b.y - 12, 14, true, b.hp <= 0);
  },
  eraser(b) {
    const r = b.def.r;
    ctx.fillStyle = "#f4c7d8";
    ctx.fillRect(b.x - r, b.y - r, r * 2, r * 0.9);
    ctx.fillStyle = "#fff";
    ctx.fillRect(b.x - r, b.y - r + r * 0.9, r * 2, r * 1.1);
    ink(4); ctx.strokeRect(b.x - r, b.y - r, r * 2, r * 2);
    ctx.beginPath(); ctx.moveTo(b.x - r, b.y - r + r * 0.9); ctx.lineTo(b.x + r, b.y - r + r * 0.9); ctx.stroke();
    eyes(b.x, b.y - 8, 16, b.phase > 0, b.hp <= 0);
    ctx.beginPath(); ctx.moveTo(b.x - 10, b.y + 22); ctx.lineTo(b.x + 10, b.y + 22 + (b.phase > 0 ? 6 : -4)); ctx.stroke();
  },
  inkopus(b) {
    // legs
    ink(4); ctx.fillStyle = b.def.color;
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.15 + (0.7 * i) / 5);
      const lx = b.x + Math.cos(a) * b.def.r * 1.1;
      ctx.beginPath();
      ctx.moveTo(lx, b.y + b.def.r * 0.5);
      ctx.quadraticCurveTo(lx + wob(i * 3, 12), b.y + b.def.r + 26, lx + wob(i * 7, 18), b.y + b.def.r + 44);
      ctx.stroke();
    }
    blob(b.x, b.y, b.def.r, 6, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fff";
    for (const dx of [-18, 18]) { ctx.beginPath(); ctx.arc(b.x + dx, b.y - 10, 10, 0, 7); ctx.fill(); }
    eyes(b.x, b.y - 10, 18, b.phase > 0, b.hp <= 0);
  },
  colossus(b) {
    const r = b.def.r;
    ctx.fillStyle = b.def.color;
    ctx.fillRect(b.x - r, b.y - r, r * 2, r * 2);
    ink(5); ctx.strokeRect(b.x - r, b.y - r, r * 2, r * 2);
    // cracks
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(b.x - r + 10, b.y - r + 8); ctx.lineTo(b.x - r + 26, b.y - r + 30); ctx.lineTo(b.x - r + 14, b.y - r + 44); ctx.stroke();
    ctx.fillStyle = "#fff";
    for (const dx of [-20, 20]) { ctx.beginPath(); ctx.arc(b.x + dx, b.y - 14, 10, 0, 7); ctx.fill(); }
    eyes(b.x, b.y - 14, 20, true, b.hp <= 0);
    ink(4); ctx.beginPath(); ctx.moveTo(b.x - 14, b.y + 24); ctx.lineTo(b.x + 14, b.y + 24); ctx.stroke();
  },
  ace(b) {
    const dir = Math.cos(G.time * (b.def.move.speed || 1)) >= 0 ? 1 : -1;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(b.x + dir * (b.def.r + 26), b.y);
    ctx.lineTo(b.x - dir * b.def.r, b.y - b.def.r * 0.7);
    ctx.lineTo(b.x - dir * b.def.r * 0.4, b.y);
    ctx.lineTo(b.x - dir * b.def.r, b.y + b.def.r * 0.7);
    ctx.closePath(); ctx.fill(); ink(4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x - dir * b.def.r * 0.4, b.y); ctx.lineTo(b.x + dir * (b.def.r + 26), b.y); ctx.stroke();
    eyes(b.x + dir * 14, b.y - 10, 7, b.phase > 0, b.hp <= 0);
  },
  pencil(b) {
    const r = b.def.r;
    // pencil body (vertical)
    ctx.fillStyle = "#f2b632";
    ctx.fillRect(b.x - 20, b.y - r, 40, r * 1.5);
    ink(4); ctx.strokeRect(b.x - 20, b.y - r, 40, r * 1.5);
    // tip
    ctx.fillStyle = "#e8d5b5";
    ctx.beginPath(); ctx.moveTo(b.x - 20, b.y + r * 0.5); ctx.lineTo(b.x + 20, b.y + r * 0.5); ctx.lineTo(b.x, b.y + r * 0.5 + 34); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#2b2a33";
    ctx.beginPath(); ctx.moveTo(b.x - 7, b.y + r * 0.5 + 22); ctx.lineTo(b.x + 7, b.y + r * 0.5 + 22); ctx.lineTo(b.x, b.y + r * 0.5 + 34); ctx.closePath(); ctx.fill();
    // eraser crown
    ctx.fillStyle = "#e0475b";
    ctx.fillRect(b.x - 20, b.y - r - 16, 40, 16); ctx.strokeRect(b.x - 20, b.y - r - 16, 40, 16);
    eyes(b.x, b.y - r * 0.35, 11, true, b.hp <= 0);
    // cape
    ctx.fillStyle = "rgba(43,42,51,.85)";
    ctx.beginPath();
    ctx.moveTo(b.x - 20, b.y - r * 0.5);
    ctx.quadraticCurveTo(b.x - 60 + wob(3, 8), b.y + 30, b.x - 44 + wob(8, 10), b.y + r);
    ctx.lineTo(b.x - 20, b.y + r * 0.4);
    ctx.closePath(); ctx.fill();
  },
};

function drawBoss() {
  const b = G.boss;
  ctx.save();
  if (b.flash > 0) { ctx.filter = "brightness(2.5)"; }
  if (b.stun > 0) ctx.translate(wob(1, 3), 0);
  (BOSS_DRAW[b.def.id] || BOSS_DRAW.blotto)(b);
  ctx.restore();
}

function drawBullets() {
  // player bullets
  ctx.fillStyle = "#4a6cd4";
  for (const bl of G.pb) {
    ctx.beginPath(); ctx.arc(bl.x, bl.y, bl.r, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(74,108,212,.4)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bl.x - bl.vx * 0.02, bl.y - bl.vy * 0.02); ctx.lineTo(bl.x, bl.y); ctx.stroke();
  }
  // enemy stuff
  for (const e of G.eb) {
    if (e.type === "pink") {
      ctx.fillStyle = "#ff7bac";
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.age * 3);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? e.r : e.r * 0.45;
        const a = (Math.PI * i) / 5;
        i === 0 ? ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill(); ink(2); ctx.stroke(); ctx.restore();
    } else if (e.type === "chaser") {
      ctx.fillStyle = "#fff";
      blob(e.x, e.y, e.r, e.x * 0.01, 7); ctx.fill(); ink(3); ctx.stroke();
      eyes(e.x, e.y - 2, 5, true, false);
    } else if (e.type === "wave") {
      ctx.fillStyle = "#2b2a33";
      ctx.beginPath();
      ctx.moveTo(e.x - 20, FLOOR + 6);
      ctx.quadraticCurveTo(e.x, FLOOR - 34 + wob(e.x * 0.1, 4), e.x + 20, FLOOR + 6);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = e.type === "homing" ? "#7a4a8f" : "#2b2a33";
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 7); ctx.fill();
      if (e.type === "homing") { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 0.4, 0, 7); ctx.fill(); }
    }
  }
  // beams
  for (const hz of G.hazards) {
    if (hz.age < hz.tel) {
      ctx.fillStyle = "rgba(224,71,91," + (0.15 + 0.2 * Math.abs(Math.sin(G.time * 10))) + ")";
      ctx.fillRect(hz.x, hz.y, hz.w, hz.h);
      ctx.fillStyle = "#e0475b"; ctx.font = "700 28px 'Segoe Print', cursive"; ctx.textAlign = "center";
      ctx.fillText("!", hz.x + hz.w / 2, hz.y + Math.min(60, hz.h / 2));
    } else {
      ctx.fillStyle = "rgba(224,71,91,.85)";
      ctx.fillRect(hz.x, hz.y, hz.w, hz.h);
      ink(3); ctx.strokeRect(hz.x, hz.y, hz.w, hz.h);
    }
  }
}

function drawFx() {
  for (const f of G.fx) {
    const k = f.age / f.ttl;
    if (f.type === "hit") {
      ctx.strokeStyle = "rgba(43,42,51," + (1 - k) + ")"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(f.x, f.y, 6 + k * 14, 0, 7); ctx.stroke();
    } else if (f.type === "parry") {
      ctx.strokeStyle = "rgba(255,123,172," + (1 - k) + ")"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(f.x, f.y, 10 + k * 30, 0, 7); ctx.stroke();
    } else if (f.type === "poof" || f.type === "superflash") {
      ctx.fillStyle = "rgba(43,42,51," + (0.5 * (1 - k)) + ")";
      blob(f.x, f.y, 14 + k * (f.type === "superflash" ? 160 : 30), f.x, 8); ctx.fill();
    } else if (f.type === "ghost") {
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = "#fff";
      blob(f.x, f.y - k * 60, 12, 2, 7); ctx.fill(); ink(2.5); ctx.stroke();
      eyes(f.x, f.y - 3 - k * 60, 4, false, true);
      ctx.globalAlpha = 1;
    }
  }
}

function drawHUD() {
  // hearts
  G.players.forEach((p, i) => {
    const baseX = i === 0 ? 24 : W - 24 - 3 * 26;
    ctx.font = "22px sans-serif"; ctx.textAlign = "left";
    const maxHp = G.expert ? 2 : 3;
    for (let h = 0; h < maxHp; h++) {
      ctx.globalAlpha = h < p.hp ? 1 : 0.18;
      ctx.fillText("❤️", baseX + h * 26, 34);
    }
    ctx.globalAlpha = 1;
    // super meter
    const mx = i === 0 ? 24 : W - 24 - 60;
    ctx.fillStyle = p.meter >= 100 ? "#ff7bac" : "rgba(43,42,51,.25)";
    ctx.fillRect(mx, 44, 60 * Math.min(1, p.meter / 100), 7);
    ink(2); ctx.strokeRect(mx, 44, 60, 7);
    if (p.meter >= 100) { ctx.fillStyle = "#e0475b"; ctx.font = "700 12px 'Segoe Print', cursive"; ctx.fillText(i18n.t("hud.superReady"), mx, 66); }
  });
  // boss bar
  const b = G.boss;
  if (b) {
    const bw = 420, bx = (W - bw) / 2, by = H - 30;
    ctx.fillStyle = "rgba(43,42,51,.15)"; ctx.fillRect(bx, by, bw, 14);
    ctx.fillStyle = "#e0475b"; ctx.fillRect(bx, by, bw * Math.max(0, b.hp / b.maxHp), 14);
    ink(3); ctx.strokeRect(bx + wob(1, 1), by + wob(2, 1), bw, 14);
    ctx.fillStyle = "#2b2a33"; ctx.font = "700 15px 'Segoe Print', cursive"; ctx.textAlign = "center";
    ctx.fillText(i18n.t("boss." + b.def.id + ".name") + (G.expert ? " 💀" : ""), W / 2, by - 6);
  }
}

function drawBanner() {
  if (!G.banner) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(247,244,233,.75)";
  ctx.fillRect(0, H / 2 - 80, W, 150);
  ctx.fillStyle = "#e0475b";
  ctx.font = "900 " + (G.banner.text.length > 4 ? 56 : 84) + "px 'Segoe Print', cursive";
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.03 + Math.sin(G.time * 3) * 0.015);
  ctx.fillText(G.banner.text, 0, 10);
  ctx.restore();
  if (G.banner.sub) {
    ctx.fillStyle = "#2b2a33"; ctx.font = "700 20px 'Segoe Print', cursive";
    ctx.fillText(G.banner.sub, W / 2, H / 2 + 52);
  }
  ctx.restore();
}

function drawDefeatProgress() {
  if (G.state !== "defeat") return;
  const b = G.boss;
  const bw = 380, bx = (W - bw) / 2, by = H / 2 + 80;
  ctx.fillStyle = "rgba(43,42,51,.15)"; ctx.fillRect(bx, by, bw, 10);
  const prog = 1 - b.hp / b.maxHp;
  ctx.fillStyle = "#4a6cd4"; ctx.fillRect(bx, by, bw * prog, 10);
  ink(2.5); ctx.strokeRect(bx, by, bw, 10);
  ctx.fillStyle = "#2b2a33"; ctx.font = "700 15px 'Segoe Print', cursive"; ctx.textAlign = "center";
  ctx.fillText(i18n.t("defeat.progress").replace("{pct}", Math.round((b.hp / b.maxHp) * 100)), W / 2, by + 32);
}

function render() {
  ctx.save();
  if (G.shake > 0) ctx.translate((Math.random() - 0.5) * G.shake * 22, (Math.random() - 0.5) * G.shake * 22);
  paper();
  if (G.state !== "menu") {
    drawPlatforms();
    drawBullets();
    if (G.boss) drawBoss();
    for (const p of G.players) drawPlayer(p);
    drawFx();
    drawHUD();
    drawBanner();
    drawDefeatProgress();
    if (G.state === "paused") {
      ctx.fillStyle = "rgba(247,244,233,.8)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#2b2a33"; ctx.font = "900 60px 'Segoe Print', cursive"; ctx.textAlign = "center";
      ctx.fillText(i18n.t("hud.paused"), W / 2, H / 2);
    }
    if (Sound.muted) { ctx.font = "16px sans-serif"; ctx.textAlign = "right"; ctx.fillText("🔇", W - 10, H - 44); }
  }
  ctx.restore();
}

/* ---------- main loop ---------- */
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  const STEP = 1 / 60;
  while (acc >= STEP) { update(STEP); acc -= STEP; }
  render();
}
requestAnimationFrame(frame);
showOverlay("menu");
