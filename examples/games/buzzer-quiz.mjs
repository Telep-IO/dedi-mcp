// dedi:instant
// A quiz for up to 32 people. The first right answer scores. Change QUESTIONS to make it yours.
export const config = { maxPlayers: 32 };

export const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Buzzer quiz</title>
<style>body{background:#0b0b14;color:#faf9ff;font:16px/1.5 system-ui;text-align:center;margin:4vh auto;width:min(92vw,460px)}button,input{font:inherit;border-radius:10px;border:1px solid #45455c;background:#1c1c2e;color:inherit;padding:10px 14px}
#answers{display:grid;gap:10px}ol{text-align:left}</style>
<h1>Buzzer quiz</h1><p><input id="name" maxlength="16" placeholder="Your name" aria-label="Your name"> <button id="save">Save name</button></p>
<h2 id="question">Connecting…</h2><div id="answers"></div><p id="status" role="status"></p><p><button id="next">Next question</button></p><ol id="scores"></ol>
<script src="/_dedi.js"></script><script>
const $ = (id) => document.getElementById(id);
const game = Dedi.connect({
  close: () => { $("status").textContent = "Disconnected"; },
  message(m) {
    if (m.wrong) { $("status").textContent = "Not that one. Wait for the next question."; return; }
    if (!m.question) return;
    $("question").textContent = m.question;
    $("answers").replaceChildren(...m.answers.map((text, i) => { const b = document.createElement("button"); b.textContent = text; b.disabled = Boolean(m.solved); b.onclick = () => game.send({ type: "answer", n: m.n, choice: i }); return b; }));
    $("status").textContent = m.solved ? m.solved.name + " got it: " + m.solved.answer : "";
    $("next").disabled = !m.solved;
    $("scores").replaceChildren(...m.scores.map((s) => { const li = document.createElement("li"); li.textContent = s.name + " " + s.points; return li; }));
  },
});
$("save").onclick = () => game.send({ type: "name", name: $("name").value });
$("next").onclick = () => game.send({ type: "next" });
</script>`;

// The right answer is the number after the choices, counted from 0. It never leaves the server.
const QUESTIONS = [
  ["Which planet is closest to the Sun?", ["Venus", "Mercury", "Mars", "Earth"], 1],
  ["How many sides does a hexagon have?", ["5", "6", "7", "8"], 1],
  ["Which animal is the largest?", ["African elephant", "Giraffe", "Blue whale", "Colossal squid"], 2],
  ["What does HTTP status 404 mean?", ["Not found", "Forbidden", "Server error", "Moved"], 0],
  ["Which metal is liquid at room temperature?", ["Iron", "Tin", "Lead", "Mercury"], 3],
];

const view = (state) => {
  const [question, answers] = QUESTIONS[state.n % QUESTIONS.length];
  const scores = Object.values(state.players).filter((p) => p.points).sort((a, b) => b.points - a.points).slice(0, 10).map(({ name, points }) => ({ name, points }));
  return { n: state.n, question, answers, solved: state.solved, scores };
};

export default {
  init() { return { n: 0, solved: null, wrong: [], players: {}, joined: 0 }; },
  join(state, player) {
    if (!state.players[player.id]) {
      // Keep the saved state small in a room many people pass through.
      const ids = Object.keys(state.players);
      if (ids.length >= 200) delete state.players[ids[0]];
      state.players[player.id] = { name: "Player " + ++state.joined, points: 0 };
    }
    send(player.id, view(state));
  },
  message(state, player, msg, ctx) {
    const me = state.players[player.id];
    if (!me) return;
    if (msg?.type === "name" && typeof msg.name === "string" && msg.name.trim()) me.name = msg.name.trim().slice(0, 16);
    else if (msg?.type === "next" && state.solved) { state.n++; state.solved = null; state.wrong = []; }
    else if (msg?.type === "answer" && msg.n === state.n && !state.solved && !state.wrong.includes(player.id)) {
      const [, answers, right] = QUESTIONS[state.n % QUESTIONS.length];
      if (msg.choice === right) { me.points++; state.solved = { name: me.name, answer: answers[right] }; }
      else {
        state.wrong.push(player.id);
        send(player.id, { wrong: true });
        // When everyone here has missed, show the answer so the game can go on.
        if (!ctx.players.every((id) => state.wrong.includes(id))) return;
        state.solved = { name: "Nobody", answer: answers[right] };
      }
    } else return;
    broadcast(view(state));
  },
};
