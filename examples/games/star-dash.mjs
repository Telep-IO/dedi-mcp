// dedi:instant
// Star Dash: a real-time 4Hz tick() multiplayer game for the Instant tier.
// Starts in ~1 second at $0.03/hr with zero VM boot, live scoreboard, and
// automatic hibernation when all players leave.
export const config = { maxPlayers: 16, tickMs: 250 };

export const page = `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Star Dash · Dedi Instant</title>
<style>
  body { background:#0b0b14; color:#faf9ff; font:16px/1.5 system-ui; text-align:center; margin:5vh auto; width:min(94vw,460px); }
  h1 { letter-spacing:.18em; margin:0 0 6px; }
  p { color:#bcbdd0; margin:6px 0; }
  canvas { display:block; margin:14px auto; background:#141421; border:1px solid #303042; border-radius:14px; cursor:crosshair; width:100%; max-width:420px; height:auto; touch-action:manipulation; }
  #scores { font:600 15px monospace; color:#74ffc1; min-height:1.6em; }
  #status { font-size:13px; opacity:.7; min-height:1.3em; }
</style>
<h1>STAR DASH</h1>
<p>Tap the moving star before your rivals do. First to 15 wins.</p>
<div id="scores">Connecting…</div>
<canvas id="board" width="420" height="300"></canvas>
<div id="status"></div>
<p>Send this URL to friends · instant multiplayer room</p>
<script src="/_dedi.js"></script>
<script>
const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");
const scoresEl = document.getElementById("scores");
const statusEl = document.getElementById("status");
let state = { star: { x: 210, y: 150 }, scores: {}, round: 1, winner: null, online: 1 };

function draw() {
  ctx.clearRect(0, 0, 420, 300);
  ctx.fillStyle = "#1c1c2e";
  for (let x = 42; x < 420; x += 42) ctx.fillRect(x, 0, 1, 300);
  for (let y = 30; y < 300; y += 30) ctx.fillRect(0, y, 420, 1);
  const { x, y } = state.star;
  const g = ctx.createRadialGradient(x, y, 4, x, y, 28);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.45, "#74ffc1");
  g.addColorStop(1, "rgba(116,255,193,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, 28, 0, Math.PI * 2); ctx.fill();
  const leaders = Object.entries(state.scores || {})
    .sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([id, pts]) => id.slice(0, 4).toUpperCase() + ": " + pts).join(" · ");
  scoresEl.textContent = "Round " + state.round + " · " + (leaders || "Tap the star!") + (state.winner ? " · " + state.winner.slice(0, 4).toUpperCase() + " WON!" : "");
  statusEl.textContent = (state.online || 1) + " online";
}

const conn = Dedi.connect({
  open: () => { statusEl.textContent = "Connected"; },
  close: (code) => { statusEl.textContent = code === 4000 ? "Room expired." : "Reconnecting…"; },
  message: (m) => { if (m && m.star) { state = m; draw(); } },
});

canvas.addEventListener("pointerdown", (e) => {
  const r = canvas.getBoundingClientRect();
  conn.send({ type: "tap", x: (e.clientX - r.left) * 420 / r.width, y: (e.clientY - r.top) * 300 / r.height });
});
draw();
</script>`;

function spawnStar() {
  return { x: 40 + Math.floor(Math.random() * 340), y: 40 + Math.floor(Math.random() * 220) };
}

export default {
  init() {
    return { star: { x: 210, y: 150 }, scores: {}, round: 1, tick: 0, winner: null, online: 0 };
  },
  join(state, _player, ctx) {
    state.online = ctx.players.length;
    broadcast(state);
    return state;
  },
  leave(state, _player, ctx) {
    state.online = ctx.players.length;
    broadcast(state);
    return state;
  },
  tick(state, ctx) {
    state.tick++;
    state.online = ctx.players.length;
    if (state.winner) {
      if (state.tick % 8 === 0) {
        state.round++;
        state.scores = {};
        state.winner = null;
        state.star = spawnStar();
      }
      broadcast(state);
      return state;
    }
    if (state.tick % 5 === 0) state.star = spawnStar();
    broadcast(state);
    return state;
  },
  message(state, player, msg, ctx) {
    if (msg?.type !== "tap" || state.winner) return state;
    const dx = Number(msg.x) - state.star.x;
    const dy = Number(msg.y) - state.star.y;
    if (dx * dx + dy * dy <= 32 * 32) {
      const next = (state.scores[player.id] || 0) + 1;
      state.scores[player.id] = next;
      if (next >= 15) state.winner = player.id;
      else state.star = spawnStar();
      state.online = ctx.players.length;
      broadcast(state);
    }
    return state;
  },
};
