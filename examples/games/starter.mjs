// dedi:instant
// A shared counter: everyone with the link sees every tap. Replace page and message with your game.
export const config = { maxPlayers: 32 }; // the default is 8

export const page = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tap together</title>
<button id="tap">Tap</button> <b id="taps">0</b>
<script src="/_dedi.js"></script>
<script>
const game = Dedi.connect({ message(state) { document.getElementById("taps").textContent = state.taps; } });
document.getElementById("tap").onclick = () => game.send({ type: "tap" });
</script>`;

export default {
  init() { return { taps: 0 }; },
  join(state, player) { send(player.id, state); },
  message(state, player, msg) {
    if (msg?.type !== "tap") return;
    state.taps++;
    broadcast(state);
  },
};
