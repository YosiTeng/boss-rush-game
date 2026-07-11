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
  if (attempt > 3) { setStatus(i18n.t("net.serviceUnreachable")); return; }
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
    else setStatus(i18n.t("net.connectionError") + err.type);
  });
  peer.on("connection", (conn) => {
    if (NET.conn) { try { conn.close(); } catch { } return; } // one guest max
    NET.conn = conn; NET.active = true;
    conn.on("open", () => {
      DD.G.mode = "host";
      DD.enterLevels();
      document.getElementById("levels-status").textContent = i18n.t("net.friendConnected");
    });
    conn.on("data", (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "i") DD.hostApplyRemote(msg);
    });
    conn.on("close", () => {
      NET.conn = null;
      if (DD.G.mode === "host") {
        alert(i18n.t("net.partnerLeft"));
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
  if (code.length !== 4) { setStatus(i18n.t("net.codeLength")); return; }
  setStatus(i18n.t("net.joining").replace("{code}", code));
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
      alert(i18n.t("net.hostVanished"));
      location.reload();
    });
  });
  peer.on("error", (err) => {
    if (err.type === "peer-unavailable") setStatus(i18n.t("net.roomNotFound").replace("{code}", code));
    else setStatus(i18n.t("net.connectionError") + err.type);
  });
}
