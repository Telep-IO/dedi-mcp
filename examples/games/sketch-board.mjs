// dedi:instant
// A drawing board everyone shares. New arrivals see what is already there.
export const config = { maxPlayers: 16 };

export const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sketch board</title>
<style>body{background:#0b0b14;color:#faf9ff;font:16px/1.5 system-ui;text-align:center;margin:4vh auto;width:min(92vw,460px)}button,input{font:inherit;border-radius:10px;border:1px solid #45455c;background:#1c1c2e;color:inherit;padding:10px 14px}
canvas{width:100%;background:#fff;border-radius:14px;touch-action:none;cursor:crosshair}</style>
<h1>Sketch board</h1><canvas id="c" width="400" height="400" aria-label="Shared drawing"></canvas>
<p><input type="color" id="ink" value="#7048e8" aria-label="Colour"> <button id="clear">Clear</button></p><p id="status" role="status">Connecting…</p>
<script src="/_dedi.js"></script><script>
const c = document.getElementById("c"), g = c.getContext("2d"), status = document.getElementById("status");
g.lineWidth = 4; g.lineCap = g.lineJoin = "round";
function draw({ ink, points }) { g.strokeStyle = ink; g.beginPath(); g.moveTo(points[0], points[1]); for (let i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]); g.stroke(); }
const room = Dedi.connect({
  open: () => { g.clearRect(0, 0, 400, 400); status.textContent = "Draw something."; },
  close: () => { status.textContent = "Disconnected"; },
  message(m) { if (m.clear) g.clearRect(0, 0, 400, 400); if (m.strokes) m.strokes.forEach(draw); },
});
let points = null;
const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top].map((v) => Math.max(0, Math.min(400, Math.round(v * 400 / r.width)))); };
const flush = () => { if (points && points.length > 2) { const stroke = { ink: document.getElementById("ink").value, points }; draw(stroke); room.send({ type: "stroke", ...stroke }); points = points.slice(-2); } };
c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); const p = at(e); points = [...p, ...p]; flush(); };
c.onpointermove = (e) => { if (!points) return; points.push(...at(e)); if (points.length >= 40) flush(); };
c.onpointerup = c.onpointercancel = () => { flush(); points = null; };
document.getElementById("clear").onclick = () => room.send({ type: "clear" });
</script>`;

const MAX_NUMBERS = 8000; // about 32 KB of saved points

export default {
  init() { return { strokes: [], size: 0 }; },
  join(state, player) {
    // One message can hold 8 KiB, so send the drawing in parts.
    for (let i = 0, part = [], n = 0; i < state.strokes.length; i++) {
      part.push(state.strokes[i]);
      n += state.strokes[i].points.length + 12;
      if (n > 1200 || i === state.strokes.length - 1) { send(player.id, { strokes: part }); part = []; n = 0; }
    }
  },
  message(state, player, msg) {
    if (msg?.type === "clear") { state.strokes = []; state.size = 0; broadcast({ clear: true }); return; }
    if (msg?.type !== "stroke" || !/^#[0-9a-f]{6}$/.test(msg.ink) || !Array.isArray(msg.points)) return;
    const points = msg.points.slice(0, 80);
    if (points.length < 4 || points.length % 2 || !points.every((v) => Number.isInteger(v) && v >= 0 && v <= 400)) return;
    const stroke = { ink: msg.ink, points };
    state.strokes.push(stroke);
    state.size += points.length + 12;
    // Drop the oldest lines when the board is full.
    while (state.size > MAX_NUMBERS) state.size -= state.strokes.shift().points.length + 12;
    broadcast({ strokes: [stroke] });
  },
};
