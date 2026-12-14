# Dedi MCP server

The official remote MCP server for [Dedi](https://dedi.run), dedicated multiplayer game server hosting. Your AI agent can launch a game server on its own VM, hand players a browser play link at `<id>.dedi.games`, add hours, check billing and clean up.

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
| dedi_launch_server | $0.12 per hour | Launch a server (supported game or your own Node.js server) |
| dedi_server_status | Free | Provisioning stage, play URL, expiry |
| dedi_list_servers | Free | Every server on the account |
| dedi_extend_server | $0.12 per hour | Add hours to a running server |
| dedi_delete_server | Free | Delete a server (needs the name twice) |
| dedi_billing | Free | Balance, card payments and credit ledger |
| dedi_top_up | $5 checkout | Stripe checkout link for $5 of credits |
| dedi_server_logs | Free | Recent server output for debugging |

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
