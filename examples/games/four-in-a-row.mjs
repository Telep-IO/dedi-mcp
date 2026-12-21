// dedi:instant
// Four in a row. The first two people to join play, everyone else watches.
// The server checks turns and wins, so editing the page in a browser cannot cheat.
export const config = { maxPlayers: 32 };

export const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Four in a row</title>
<style>body{background:#0b0b14;color:#faf9ff;font:16px/1.5 system-ui;text-align:center;margin:4vh auto;width:min(92vw,460px)}button,input{font:inherit;border-radius:10px;border:1px solid #45455c;background:#1c1c2e;color:inherit;padding:10px 14px}
#board{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;background:#23407a;padding:8px;border-radius:14px}
#board button{aspect-ratio:1;border-radius:50%;padding:0;border:0;background:#0b0b14}#board .r{background:#ff6b6b}#board .y{background:#ffd43b}</style>
<h1>Four in a row</h1><p id="status" role="status">Connecting…</p><div id="board"></div><p><button id="again">New game</button></p>
<script src="/_dedi.js"></script><script>
const board = document.getElementById("board"), status = document.getElementById("status");
for (let i = 0; i < 42; i++) { const b = document.createElement("button"); b.setAttribute("aria-label", "Column " + (i % 7 + 1)); b.onclick = () => game.send({ type: "drop", column: i % 7 }); board.append(b); }
const names = { r: "Red", y: "Yellow" };
let you = null;
const game = Dedi.connect({
  close: () => { status.textContent = "Disconnected"; },
  message(m) {
    if ("you" in m) you = m.you;
    if (!m.cells) return;
    [...board.children].forEach((b, i) => { b.className = m.cells[i] === "." ? "" : m.cells[i]; });
    status.textContent = (you ? "You are " + names[you] + ". " : "You are watching. ") + (m.winner === "draw" ? "It is a draw." : m.winner ? names[m.winner] + " wins!" : m.ready ? names[m.turn] + " to move." : "Waiting for a second player.");
  },
});
document.getElementById("again").onclick = () => game.send({ type: "again" });
</script>`;

const fresh = () => ({ cells: ".".repeat(42), turn: "r", winner: null });
const colour = (state, id) => (state.seats.r === id ? "r" : state.seats.y === id ? "y" : null);
const view = (state) => ({ cells: state.cells, turn: state.turn, winner: state.winner, ready: Boolean(state.seats.r && state.seats.y) });

function won(cells, at, who) {
  const row = Math.floor(at / 7), column = at % 7;
  return [[0, 1], [1, 0], [1, 1], [1, -1]].some(([dr, dc]) => {
    let run = 1;
    for (const way of [1, -1]) {
      for (let r = row + dr * way, c = column + dc * way; r >= 0 && r < 6 && c >= 0 && c < 7 && cells[r * 7 + c] === who; r += dr * way, c += dc * way) run++;
    }
    return run >= 4;
  });
}

export default {
  init() { return { ...fresh(), seats: { r: null, y: null } }; },
  join(state, player) {
    if (!colour(state, player.id)) {
      if (!state.seats.r) state.seats.r = player.id;
      else if (!state.seats.y) state.seats.y = player.id;
    }
    send(player.id, { you: colour(state, player.id) });
    broadcast(view(state));
  },
  leave(state, player) {
    // Free the seat only between games, so a dropped phone can come back to its turn.
    const mine = colour(state, player.id);
    if (mine && (state.winner || !view(state).ready)) state.seats[mine] = null;
    broadcast(view(state));
  },
  message(state, player, msg, ctx) {
    const mine = colour(state, player.id);
    if (!mine) return;
    if (msg?.type === "again") {
      Object.assign(state, fresh());
      // Give the seat of someone who left to a person who is watching.
      for (const seat of ["r", "y"]) {
        if (ctx.players.includes(state.seats[seat])) continue;
        state.seats[seat] = null;
        state.seats[seat] = ctx.players.find((id) => !colour(state, id)) ?? null;
        if (state.seats[seat]) send(state.seats[seat], { you: seat });
      }
    }
    else if (msg?.type === "drop") {
      const column = msg.column;
      if (state.winner || state.turn !== mine || !view(state).ready || !Number.isInteger(column) || column < 0 || column > 6) return;
      let row = 5;
      while (row >= 0 && state.cells[row * 7 + column] !== ".") row--;
      if (row < 0) return;
      const at = row * 7 + column;
      state.cells = state.cells.slice(0, at) + mine + state.cells.slice(at + 1);
      if (won(state.cells, at, mine)) state.winner = mine;
      else if (!state.cells.includes(".")) state.winner = "draw";
      state.turn = mine === "r" ? "y" : "r";
    } else return;
    broadcast(view(state));
  },
};
