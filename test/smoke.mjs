// Usage: node test/smoke.mjs [base]  (default: local worker module). Never pays or launches.
const base = process.argv[2];
const mod = base ? null : (await import("../src/index.js")).default;
async function rpc(method, params = {}, headers = {}) {
  const req = new Request((base || "https://mcp.dedi.run") + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const res = mod ? await mod.fetch(req) : await fetch(req);
  return (await res.json());
}
const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
console.log("initialize:", init.result.serverInfo.name, init.result.protocolVersion);
const list = await rpc("tools/list");
console.log("tools:", list.result.tools.length, list.result.tools.map((t) => t.name).join(", "));
const games = await rpc("tools/call", { name: "dedi_list_games", arguments: {} });
console.log("list_games:", games.result.isError ? "ERR" : "ok", JSON.stringify(games.result.structuredContent.games));
const price = await rpc("tools/call", { name: "dedi_pricing", arguments: { hours: 3 } });
console.log("pricing:", JSON.stringify(price.result.structuredContent).slice(0, 300));
const launch = await rpc("tools/call", { name: "dedi_launch_server", arguments: { game: "orbit", hours: 1 } });
const sc = launch.result.structuredContent || {};
console.log("launch(no pay):", launch.result.isError, sc.x402Version, JSON.stringify(sc.accepts && sc.accepts[0]));
const acct = await rpc("tools/call", { name: "dedi_account", arguments: {} });
console.log("account(no token):", acct.result.isError, acct.result.content[0].text.slice(0, 80));
const bad = await rpc("tools/call", { name: "dedi_account", arguments: { access_token: "dedi_cli_invalid" } });
console.log("account(bad token):", bad.result.isError, bad.result.content[0].text.slice(0, 120));
if (process.env.SIGNIN === "1") { const s = await rpc("tools/call", { name: "dedi_sign_in", arguments: {} }); const d = s.result.structuredContent; console.log("sign_in:", s.result.isError, d && d.sign_in_url && d.sign_in_url.replace(/cli=.*/, "cli=<id>"), d && d.code ? "code ok" : ""); const f = await rpc("tools/call", { name: "dedi_sign_in_finish", arguments: { request_id: d.request_id, verifier: d.verifier, wait_seconds: 0 } }); console.log("sign_in_finish:", JSON.stringify(f.result.structuredContent)); }

if (mod) {
  const {default:assert}=await import("node:assert/strict");
  const request = args => mod.fetch(new Request("https://mcp.dedi.run/mcp",{
    method:"POST",headers:{"user-agent":"Dedi-Probe/1","content-type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"dedi_wallet_deploy",arguments:args}})
  }),{GATEWAY:{fetch:async(url,init)=>{
    assert.equal(init.headers["user-agent"],"Dedi-Probe/1");
    calls.push(JSON.parse(init.body));
    return Response.json({error:"test"},{status:400});
  }}});
  const calls=[];
  const args={source:"export default {}",tier:"auto",hours:1};
  await request(args);
  await request({...args,max_cents:3,order_id:"old"});
  assert.equal(calls.length,0);
  await request({...args,max_cents:3});
  assert.deepEqual(calls,[{...args,maxCents:3}]);
}
