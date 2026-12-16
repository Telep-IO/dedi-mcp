# Dedi MCP server

The official remote MCP server for [Dedi](https://dedi.run), which spins up a game, single player or multiplayer, and shares a link so people can try it. Your AI agent can launch the game on its own VM, hand people a browser link at `<id>.dedi.games`, add hours, check billing and clean up.

Current limits: Web builds: upload a static web export (Godot Web, Unity WebGL, or any HTML5 game folder with index.html at its root, up to 100 MiB and 2000 files) and get a free 7 day link at <id>-play.dedi.games. Game servers: one JavaScript file of 1 MiB or less, run on Node 24 with no outbound network, serving HTTP and WebSockets at <id>.dedi.games. Native server binaries are not hosted yet.

- Endpoint: `https://mcp.dedi.run/mcp` (Streamable HTTP)
- Official MCP Registry name: `run.dedi/mcp`
- Free: list games, quotes, sign-in, status
- Hosted servers: $0.12 per reserved hour, paid from prepaid card credits (sign in, $5 minimum top-up) or per launch with [x402](https://www.x402.org/) in USDC on Base with no account

## Install

Claude Code:

```
claude mcp add --transport http dedi https://mcp.dedi.run/mcp
```

Codex CLI:

```
codex mcp add dedi --url https://mcp.dedi.run/mcp
```

Cursor, VS Code, Windsurf and other clients:

```json
{ "mcpServers": { "dedi": { "url": "https://mcp.dedi.run/mcp" } } }
```

Claude.ai and Claude Desktop: Settings > Connectors > Add custom connector > `https://mcp.dedi.run/mcp`

## Sign in from an agent

`dedi_sign_in` returns a link and a code for the person. They sign in with GitHub or Google (that creates the account the first time) and enter the code. `dedi_sign_in_finish` returns a token (`dedi_cli_...`) that stays valid for 7 days of use. Send it as `Authorization: Bearer <token>` on the MCP connection, or pass it as `access_token` to account tools. This is the same browser pairing the `dedi login` CLI command uses.

## Tools

| Tool | Cost | What it does |
| --- | --- | --- |
| dedi_get_started | Free | How Dedi works: free local tier, paid hosting, games, sign-in |
| dedi_pricing | Free | Quote hours in USD and x402 USDC, plus balance when signed in |
| dedi_list_games | Free | Supported hosted games and the hourly price |
| dedi_sign_in | Free | Start browser sign-in or sign-up, returns link and code |
| dedi_sign_in_finish | Free | Wait for approval and return the account token |
| dedi_account | Free | Email, balance, servers and launches |
| dedi_launch_server | $0.12 per hour | Launch a game (Orbit, or your own single-file browser game when signed in) |
| dedi_server_status | Free | Provisioning stage, play URL, expiry |
| dedi_list_servers | Free | Every server on the account |
| dedi_extend_server | $0.12 per hour | Add hours to a running server |
| dedi_delete_server | Free | Delete a server (needs the name twice) |
| dedi_billing | Free | Balance, card payments and credit ledger |
| dedi_top_up | $5 checkout | Stripe checkout link for $5 of credits |
| dedi_server_logs | Free | Recent server output for debugging |
| dedi_upload_web_build | Free, 7 day link | Host a Godot, Unity WebGL or HTML5 build up to 2 MiB inline; bigger builds use https://api.dedi.games/upload.py |
| dedi_list_web_builds | Free | Web builds on the account with links and expiry |
| dedi_delete_web_build | Free | Delete a web build |

## Paying with x402

Call `dedi_launch_server` (or `dedi_extend_server` with `server_token`) without an account token. It returns the x402 `PaymentRequired` object in `structuredContent` with `isError: true` (120000 atomic USDC per hour on Base). Ask the user, sign the payment, then call again with the signed payload in `_meta["x402/payment"]` (or the `x402_payment` argument). The settlement receipt comes back in `_meta["x402/payment-response"]`. Save the server `id` and `token` from the result to check or extend it later.

## How it works

A stateless Cloudflare Worker that relays each tool call to the Dedi gateway at `https://app.dedi.run` (`/agent/*` for x402, `/pilot/*` and `/v1/me` for accounts). It stores nothing and holds no secrets. The gateway settles payments itself.

```
npx wrangler deploy        # deploy
node test/smoke.mjs        # test the local module (never pays or launches)
node test/smoke.mjs https://mcp.dedi.run   # test the live server
```

Made by [Telep IO LLC](https://telep.io), Valley City, Ohio. Contact jon@telep.io. MIT license.

## Deploy your own game without signing in

Use `dedi_wallet_deploy` with `source`, `hours` and `max_cents` for a free quote.
Use a wallet that supports choosing the EIP-3009 nonce. Check the file hash,
recipient, Base USDC and amount, then sign with the quoted `order.nonce`.
Repeat with `order_id` from `order.id` and the signed x402 payload in
`_meta["x402/payment"]`. Save the private token from the response and poll
`dedi_server_status`. Use `dedi_wallet_delete` with the token, id and confirm_id
to remove the game. Deleting forfeits remaining time.

[Node example](examples/wallet.mjs) for a viem-compatible signer, using direct HTTP.
A quote sends the source to Dedi. The last three lines authorize and submit a
real payment and wait for a game. Run them only within your spending authority.

```js
import { readFile } from "node:fs/promises";
import { quote, authorize, submit, waitForPlay } from "./examples/wallet.mjs";
const source = await readFile("server.mjs", "utf8");
const terms = await quote(source, 1);
const file = process.env.PRIVATE_ORDER_PATH;
await authorize({account, terms, source, hours:1, maxCents:12, file});
const server = await submit(file, source);
console.log(await waitForPlay(server));
```

Use an existing signer as `account` and a fresh file path outside the repository.
Keep the order file and server token secret. After an interruption use
`submit(file,source,{recoverOnly:true})`. Pending settlement needs reconciliation.
For a failed launch, retry with `submit(file,source)` to reuse the credit for
that same file. Never authorize a second transfer to resolve an uncertain first one.

For a smaller game, pass `tier: "instant"` with `max_cents: 3` for one hour.
The module must fit in 64 KiB, export an HTML `page` and default handlers
`init(state)` and `message(state, player, msg)`. Use `/_dedi.js` for the browser
client. There are no imports, timers or external network access. Keep the
same tier when submitting payment. The Node signing example targets VM orders.
