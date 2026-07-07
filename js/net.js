/* Doodle Doom — online co-op glue (PeerJS, host-authoritative).
   Host simulates everything; the guest sends its player's position/inputs
   30x/s and renders the host's world snapshots (20x/s). */
"use strict";

const NET = {
  peer: null, conn: null, active: false,
  send(obj) { if (this.conn && this.conn.open) { try { this.conn.send(obj); } catch { } } },
  leave() {
    this.active = false;
    try { this.conn && this.conn.close(); } catch { }
    try { this.peer && this.peer.destroy(); } catch { }
    this.peer = null; this.conn = null;
  },
};
window.NET = NET;

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PREFIX = "ddoom-";
const $n = (s) => document.getElementById(s);

function setStatus(msg) { $n("net-status").textContent = msg || ""; }

/* ---------- host ---------- */

$n("m-host").addEventListener("click", () => hostRoom(0));

function hostRoom(attempt) {
  if (attempt > 3) { setStatus("Couldn't reach the connection service — try again shortly."); return; }
  NET.leave();
  let code = "";
  for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  const peer = new Peer(PREFIX + code.toLowerCase());
  NET.peer = peer;
  peer.on("open", () => {
    $n("host-code").textContent = code;
    DD.showOverlay("hosting");
  });
  peer.on("error", (err) => {
    if (err.type === "unavailable-id") hostRoom(attempt + 1);
    else setStatus("Connection error: " + err.type);
  });
  peer.on("connection", (conn) => {
    if (NET.conn) { try { conn.close(); } catch { } return; } // one guest max
    NET.conn = conn; NET.active = true;
    conn.on("open", () => {
      DD.G.mode = "host";
      DD.enterLevels();
      document.getElementById("levels-status").textContent = "Friend connected! Pick a fight.";
    });
    conn.on("data", (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "i") DD.hostApplyRemote(msg);
    });
    conn.on("close", () => {
      NET.conn = null;
      if (DD.G.mode === "host") {
        alert("Your co-op partner disconnected. Continuing is possible but lonely — back to the menu.");
        location.reload();
      }
    });
  });
}

$n("h-back").addEventListener("click", () => { NET.leave(); DD.showOverlay("menu"); });

/* ---------- guest ---------- */

$n("m-join").addEventListener("click", () => { $n("join-box").hidden = !$n("join-box").hidden; });
$n("m-join-go").addEventListener("click", joinRoom);
$n("join-code").addEventListener("keydown", (e) => { if (e.key === "Enter") joinRoom(); });

function joinRoom() {
  const code = $n("join-code").value.trim().toUpperCase();
  if (code.length !== 4) { setStatus("Codes are 4 characters."); return; }
  setStatus("Joining " + code + "…");
  NET.leave();
  const peer = new Peer();
  NET.peer = peer;
  peer.on("open", () => {
    const conn = peer.connect(PREFIX + code.toLowerCase(), { reliable: false });
    NET.conn = conn;
    conn.on("open", () => {
      NET.active = true;
      DD.G.mode = "client";
      setStatus("");
      DD.enterLevels(); // shows "waiting for host" variant
    });
    conn.on("data", (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "s") { if (DD.G.boss) DD.applySnapshot(msg); }
      else if (msg.t === "go") DD.startFight(msg.level, msg.expert);
      else if (msg.t === "menu") DD.enterLevels();
    });
    conn.on("close", () => {
      alert("The host vanished — room's gone.");
      location.reload();
    });
  });
  peer.on("error", (err) => {
    if (err.type === "peer-unavailable") setStatus("Room " + code + " not found — double-check the code.");
    else setStatus("Connection error: " + err.type);
  });
}
