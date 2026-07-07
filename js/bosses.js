/* Doodle Doom — attack patterns + the ten bosses.
   Bosses only talk to the engine through the `api` object, so patterns are
   data + small functions. An attack = [name, params]; the engine cycles a
   phase's attack list on a timer that shrinks with difficulty.
   All speeds are px/s in a 960x540 arena, floor at y=500. */
"use strict";

/* ---------- attack primitives ---------- */

const ATTACKS = {
  /* n aimed shots, one after another */
  aimed(api, b, p) {
    const n = p.n || 1;
    for (let i = 0; i < n; i++) {
      api.after(i * (p.gap || 0.22), () => {
        const v = api.aimed(b.x, b.y, (p.speed || 300) * api.diff);
        api.spawn({ x: b.x, y: b.y, vx: v.vx, vy: v.vy, r: p.r || 9, type: "ball" });
      });
    }
  },

  /* simultaneous fan of shots around the aim line */
  fan(api, b, p) {
    const count = p.count || 3;
    const arc = (p.arc || 0.5);
    const t = api.nearestPlayer(b.x, b.y);
    const base = Math.atan2(t.y - b.y, t.x - b.x);
    for (let i = 0; i < count; i++) {
      const a = base - arc / 2 + (arc * i) / Math.max(1, count - 1);
      const s = (p.speed || 280) * api.diff;
      api.spawn({ x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: p.r || 9, type: "ball" });
    }
  },

  /* rings of bullets; optional spin between waves */
  radial(api, b, p) {
    const waves = p.waves || 1;
    for (let w = 0; w < waves; w++) {
      api.after(w * (p.gap || 0.55), () => {
        const count = p.count || 10;
        const off = (p.spin || 0) * w + api.rand() * 0.4;
        for (let i = 0; i < count; i++) {
          const a = off + (Math.PI * 2 * i) / count;
          const s = (p.speed || 190) * api.diff;
          api.spawn({ x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 8, type: "ball" });
        }
      });
    }
  },

  /* drops from the sky at random x */
  rain(api, b, p) {
    const n = p.count || 8;
    for (let i = 0; i < n; i++) {
      api.after(i * (p.gap || 0.18), () => {
        api.spawn({ x: 30 + api.rand() * (api.W - 60), y: -20, vx: 0, vy: (p.speed || 260) * api.diff, r: p.r || 10, type: "rain" });
      });
    }
  },

  /* rolling ground waves — jump them */
  wave(api, b, p) {
    const n = p.count || 1;
    for (let i = 0; i < n; i++) {
      api.after(i * (p.gap || 0.7), () => {
        const t = api.nearestPlayer(b.x, b.y);
        const dir = t.x < b.x ? -1 : 1;
        const x = b.onGround ? b.x + dir * 40 : (dir === 1 ? -20 : api.W + 20);
        api.spawn({ x, y: api.FLOOR - 16, vx: dir * (p.speed || 320) * api.diff, vy: 0, r: 16, type: "wave" });
      });
    }
  },

  /* telegraphed vertical beam columns */
  beamV(api, b, p) {
    const n = p.count || 2;
    for (let i = 0; i < n; i++) {
      api.after(i * (p.gap || 0.5), () => {
        const t = api.nearestPlayer(0, 0);
        const x = i === 0 ? t.x - 35 : 20 + api.rand() * (api.W - 110);
        api.beam(x, 0, p.w || 70, api.H, (p.tel || 0.9) / api.diff, p.act || 0.45);
      });
    }
  },

  /* horizontal beam along the ground — get on a platform! */
  beamH(api, b, p) {
    api.beam(0, api.FLOOR - (p.h || 80), api.W, p.h || 80, (p.tel || 1.1) / api.diff, p.act || 0.6);
  },

  /* slow homing orbs */
  homing(api, b, p) {
    const n = p.count || 1;
    for (let i = 0; i < n; i++) {
      api.after(i * (p.gap || 0.35), () => {
        api.spawn({ x: b.x, y: b.y - 20, vx: 0, vy: -120, r: 11, type: "homing", speed: (p.speed || 170) * api.diff, ttl: p.ttl || 6 });
      });
    }
  },

  /* bouncing balls that hug the arena */
  bouncer(api, b, p) {
    const n = p.count || 2;
    for (let i = 0; i < n; i++) {
      api.after(i * 0.3, () => {
        const dir = api.rand() < 0.5 ? -1 : 1;
        const s = (p.speed || 230) * api.diff;
        api.spawn({ x: b.x, y: b.y, vx: dir * s, vy: -s * 0.8, r: p.r || 13, type: "bouncer", ttl: p.ttl || 7 });
      });
    }
  },

  /* wall of bullets sweeping in from the side, with a gap */
  wallgap(api, b, p) {
    const rows = p.rows || 7;
    const gapAt = 1 + Math.floor(api.rand() * (rows - 2));
    const fromRight = api.rand() < 0.75;
    for (let i = 0; i < rows; i++) {
      if (i === gapAt || i === gapAt - 1) continue; // 2-row gap
      const y = 40 + (i * (api.FLOOR - 60)) / (rows - 1);
      const s = (p.speed || 240) * api.diff;
      api.spawn({ x: fromRight ? api.W + 15 : -15, y, vx: fromRight ? -s : s, vy: 0, r: 9, type: "ball", ttl: 8 });
    }
  },

  /* parryable pink star — dash through it for super meter */
  pink(api, b, p) {
    const n = p.count || 1;
    for (let i = 0; i < n; i++) {
      api.after(i * 0.4, () => {
        api.spawn({ x: b.x, y: b.y - 30, vx: -60 - api.rand() * 60, vy: -40 + api.rand() * 80, r: 14, type: "pink", ttl: 9 });
      });
    }
  },

  /* little chaser minions */
  minions(api, b, p) {
    const n = p.count || 1;
    for (let i = 0; i < n; i++) {
      api.after(i * 0.4, () => {
        api.spawn({
          x: api.rand() < 0.5 ? -20 : api.W + 20,
          y: p.fly ? 100 + api.rand() * 200 : api.FLOOR - 18,
          vx: 0, vy: 0, r: 15, type: "chaser",
          hp: p.hp || 3, fly: !!p.fly, speed: (p.speed || 120) * api.diff, ttl: 20,
        });
      });
    }
  },
};

/* ---------- boss roster ---------- */
/* until = hp fraction at which the phase ends; last phase runs to 0.
   interval = [min,max] seconds between attacks (engine divides by difficulty). */

const BOSSES = [
  {
    id: "blotto", name: "Blotto", sub: "The Angry Ink Blot", emoji: "🫠",
    hp: 280, r: 46, color: "#3d3a52", move: { style: "hover", x: 780, y: 240 },
    platforms: [{ x: 380, y: 380, w: 160 }],
    phases: [
      { until: 0.55, interval: [1.7, 2.3], attacks: [["aimed", { n: 1, speed: 300 }], ["radial", { count: 8, speed: 165 }], ["aimed", { n: 2, speed: 300 }]] },
      { until: 0, interval: [1.3, 1.8], attacks: [["aimed", { n: 3, speed: 320, gap: 0.2 }], ["radial", { count: 12, speed: 185 }], ["pink", {}], ["fan", { count: 3, speed: 300 }]] },
    ],
  },
  {
    id: "kettle", name: "Grandma Kettle", sub: "Steamed & Steaming", emoji: "🫖",
    hp: 340, r: 48, color: "#7a4a8f", move: { style: "pace", speed: 90, minX: 560, maxX: 880 },
    platforms: [{ x: 180, y: 370, w: 150 }, { x: 420, y: 280, w: 140 }],
    phases: [
      { until: 0.6, interval: [1.6, 2.2], attacks: [["fan", { count: 3, speed: 280 }], ["rain", { count: 6, speed: 250 }]] },
      { until: 0.3, interval: [1.3, 1.8], attacks: [["rain", { count: 9, speed: 280, gap: 0.15 }], ["wave", { count: 1, speed: 300 }], ["pink", {}]] },
      { until: 0, interval: [1.1, 1.6], attacks: [["fan", { count: 5, speed: 300 }], ["rain", { count: 8, speed: 300 }], ["wave", { count: 2, speed: 320 }]] },
    ],
  },
  {
    id: "wobble", name: "Wobble Witch", sub: "She Hexes, You Vexes", emoji: "🧙",
    hp: 400, r: 42, color: "#2f7d4f", move: { style: "fly8", cx: 700, cy: 220, rx: 180, ry: 110, speed: 0.9 },
    platforms: [{ x: 400, y: 360, w: 160 }],
    phases: [
      { until: 0.6, interval: [1.6, 2.1], attacks: [["homing", { count: 1, speed: 165 }], ["aimed", { n: 2, speed: 310 }]] },
      { until: 0.3, interval: [1.3, 1.8], attacks: [["homing", { count: 2, speed: 175, gap: 0.5 }], ["radial", { count: 10, speed: 190 }], ["pink", {}]] },
      { until: 0, interval: [1.1, 1.6], attacks: [["homing", { count: 2, speed: 185 }], ["rain", { count: 8, speed: 280 }], ["fan", { count: 4, speed: 300 }]] },
    ],
  },
  {
    id: "sharky", name: "Sketchy the Shark", sub: "Land Shark. Sorry.", emoji: "🦈",
    hp: 460, r: 52, color: "#3a6ea5", move: { style: "pace", speed: 200, minX: 480, maxX: 900, onGround: true },
    platforms: [{ x: 160, y: 380, w: 150 }, { x: 640, y: 300, w: 150 }],
    phases: [
      { until: 0.6, interval: [1.5, 2.0], attacks: [["wave", { count: 2, speed: 330 }], ["aimed", { n: 2, speed: 320 }]] },
      { until: 0.3, interval: [1.2, 1.7], attacks: [["wave", { count: 3, speed: 350, gap: 0.55 }], ["bouncer", { count: 2 }], ["pink", {}]] },
      { until: 0, interval: [1.1, 1.5], attacks: [["wallgap", { speed: 250 }], ["wave", { count: 2, speed: 380 }], ["fan", { count: 3, speed: 330 }]] },
    ],
  },
  {
    id: "dragon", name: "Crayon Dragon", sub: "Breathes Scribbles", emoji: "🐉",
    hp: 520, r: 55, color: "#c2452e", move: { style: "hover", x: 790, y: 200, bob: 40 },
    platforms: [{ x: 200, y: 360, w: 150 }, { x: 470, y: 270, w: 150 }],
    phases: [
      { until: 0.6, interval: [1.5, 2.0], attacks: [["beamV", { count: 2 }], ["fan", { count: 3, speed: 300 }]] },
      { until: 0.3, interval: [1.3, 1.7], attacks: [["beamV", { count: 3, gap: 0.45 }], ["rain", { count: 8, speed: 290 }], ["pink", {}]] },
      { until: 0, interval: [1.1, 1.5], attacks: [["beamH", {}], ["homing", { count: 2, speed: 180 }], ["beamV", { count: 3 }], ["radial", { count: 12, speed: 200 }]] },
    ],
  },
  {
    id: "eraser", name: "The Eraser", sub: "Un-draws You", emoji: "🧽",
    hp: 560, r: 50, color: "#c46a9e", move: { style: "hop", minX: 540, maxX: 880, hopV: 620 },
    platforms: [{ x: 180, y: 350, w: 160 }],
    phases: [
      { until: 0.6, interval: [1.5, 2.0], attacks: [["wallgap", { speed: 230 }], ["aimed", { n: 3, speed: 320, gap: 0.18 }]] },
      { until: 0.3, interval: [1.2, 1.7], attacks: [["wallgap", { speed: 270 }], ["bouncer", { count: 3, speed: 240 }], ["pink", {}]] },
      { until: 0, interval: [1.0, 1.5], attacks: [["wallgap", { speed: 300 }], ["radial", { count: 14, speed: 205 }], ["wave", { count: 2, speed: 340 }]] },
    ],
  },
  {
    id: "inkopus", name: "Inkopus", sub: "Eight Arms, Zero Chill", emoji: "🐙",
    hp: 620, r: 58, color: "#54428e", move: { style: "hover", x: 740, y: 260, bob: 55 },
    platforms: [{ x: 170, y: 380, w: 140 }, { x: 400, y: 290, w: 140 }],
    phases: [
      { until: 0.6, interval: [1.5, 2.0], attacks: [["radial", { count: 12, speed: 185, waves: 2, spin: 0.28, gap: 0.5 }], ["minions", { count: 1 }]] },
      { until: 0.3, interval: [1.3, 1.7], attacks: [["radial", { count: 16, speed: 195, spin: 0.3 }], ["homing", { count: 2, speed: 175 }], ["pink", {}]] },
      { until: 0, interval: [1.1, 1.5], attacks: [["radial", { count: 14, speed: 205, waves: 3, spin: 0.32, gap: 0.42 }], ["minions", { count: 2, fly: true, speed: 140 }], ["rain", { count: 7, speed: 290 }]] },
    ],
  },
  {
    id: "colossus", name: "Crayon Colossus", sub: "Built Different (Badly)", emoji: "🗿",
    hp: 700, r: 64, color: "#8a6b3d", move: { style: "pace", speed: 70, minX: 600, maxX: 880, onGround: true, stomp: true },
    platforms: [{ x: 160, y: 370, w: 150 }, { x: 400, y: 270, w: 150 }],
    phases: [
      { until: 0.6, interval: [1.5, 2.0], attacks: [["bouncer", { count: 3, speed: 240 }], ["wave", { count: 2, speed: 320 }]] },
      { until: 0.3, interval: [1.3, 1.7], attacks: [["beamV", { count: 4, gap: 0.4 }], ["bouncer", { count: 3, speed: 260 }], ["pink", {}]] },
      { until: 0, interval: [1.0, 1.5], attacks: [["wallgap", { speed: 280 }], ["wave", { count: 3, speed: 340, gap: 0.5 }], ["rain", { count: 9, speed: 300 }]] },
    ],
  },
  {
    id: "ace", name: "The Paper Ace", sub: "Sky Full of Spite", emoji: "✈️",
    hp: 760, r: 46, color: "#3f7d8c", move: { style: "fly8", cx: 640, cy: 190, rx: 260, ry: 120, speed: 1.4 },
    platforms: [{ x: 220, y: 360, w: 150 }, { x: 560, y: 360, w: 150 }],
    phases: [
      { until: 0.6, interval: [1.4, 1.9], attacks: [["fan", { count: 5, speed: 310 }], ["minions", { count: 2, fly: true, speed: 150 }]] },
      { until: 0.3, interval: [1.2, 1.6], attacks: [["rain", { count: 12, speed: 320, gap: 0.12 }], ["aimed", { n: 3, speed: 360, gap: 0.15 }], ["pink", {}]] },
      { until: 0, interval: [1.0, 1.4], attacks: [["beamV", { count: 5, gap: 0.35 }], ["homing", { count: 3, speed: 185, gap: 0.4 }], ["fan", { count: 5, speed: 330 }]] },
    ],
  },
  {
    id: "pencil", name: "THE PENCIL LORD", sub: "He Who Draws Your Doom", emoji: "✏️",
    hp: 900, r: 56, color: "#1f1d28", move: { style: "teleport", spots: [[780, 220], [480, 160], [820, 380], [560, 300]], stay: 3.2 },
    platforms: [{ x: 170, y: 380, w: 140 }, { x: 410, y: 290, w: 140 }, { x: 650, y: 380, w: 140 }],
    phases: [
      { until: 0.66, interval: [1.3, 1.8], attacks: [["fan", { count: 5, speed: 320 }], ["radial", { count: 14, speed: 200 }], ["wave", { count: 2, speed: 340 }]] },
      { until: 0.33, interval: [1.1, 1.5], attacks: [["beamV", { count: 4, gap: 0.4 }], ["homing", { count: 3, speed: 185 }], ["wallgap", { speed: 280 }], ["pink", {}]] },
      { until: 0, interval: [0.9, 1.3], attacks: [["radial", { count: 18, speed: 210, spin: 0.3, waves: 2, gap: 0.45 }], ["beamH", {}], ["rain", { count: 10, speed: 320 }], ["minions", { count: 2, fly: true, speed: 150 }], ["pink", {}]] },
    ],
  },
];
