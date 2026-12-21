import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";

async function call(name, gateway, args = {}) {
  const request = new Request("https://mcp.dedi.run/mcp", {
    method: "POST",
    body: JSON.stringify({jsonrpc:"2.0", id:1, method:"tools/call", params:{name, arguments:{game:"orbit", hours:1, ...args}}}),
  });
  return (await (await worker.fetch(request, {GATEWAY:gateway})).json()).result;
}

test("unsigned request reaches gateway binding and passes through 402", async () => {
  const terms = { x402Version:2, accepts:[{amount:"120000"}] };
  const result = await call("dedi_launch_server", {fetch(url, options) {
    assert.equal(url, "https://app.dedi.run/agent/deploy");
    assert.deepEqual(JSON.parse(options.body), {game:"orbit",hours:1});
    return Response.json(terms,{status:402});
  }});
  assert.deepEqual(result.structuredContent, terms);
});

test("outage cannot masquerade as a live price", async () => {
  const result = await call("dedi_pricing", {fetch:()=>new Response("",{status:502})});
  assert.equal(result.isError,true);
});

test("custom source never falls back to a paid Orbit launch", async () => {
  let called = false;
  const result = await call("dedi_launch_server", {fetch() { called = true; }}, {source:"example"});
  assert.equal(called,false);
  assert.match(result.content[0].text,/dedi_sign_in/);
});

test("wallet deployment keeps source and cap, requires an order for payment", async () => {
  const args={source:"game file",max_cents:12};
  const service={fetch(url,options) {
    assert.equal(url,"https://app.dedi.run/agent/custom");
    assert.deepEqual(JSON.parse(options.body),{source:args.source,tier:"vm",hours:1,maxCents:12});
    return Response.json({accepts:[],order:{id:"order"}},{status:402});
  }};
  const q=await call("dedi_wallet_deploy",service,args);
  assert.equal(q.structuredContent.order.id,"order");
  const bad=await call("dedi_wallet_deploy",service,{...args,x402_payment:"test"});
  assert.match(bad.content[0].text,/order_id/);
});

test("signed-in quote identifies top-up as next tool", async () => {
  const result=await call("dedi_quote",{fetch(url,options){
    assert.equal(url,"https://app.dedi.run/pilot/quote");
    assert.equal(options.headers.authorization,"Bearer fixture");
    return Response.json({balance:0,cents:12,next:"checkout"});
  }},{access_token:"fixture"});
  assert.equal(result.structuredContent.nextTool,"dedi_top_up");
});

test("Instant quote forwards the explicit tier and three-cent cap",async()=>{
  const result=await call("dedi_wallet_deploy",{fetch(url,options){
    const data=JSON.parse(options.body);
    assert.equal(data.tier,"instant");
    assert.equal(data.maxCents,3);
    return Response.json({accepts:[],order:{cents:3}},{status:402});
  }},{source:"game",tier:"instant",max_cents:3});
  assert.equal(result.structuredContent.order.cents,3);
});

const account = (seen, overview = {}) => ({fetch(url, options) {
  const path = new URL(url).pathname, body = options.body && JSON.parse(options.body);
  seen.push([path, body]);
  if (path === "/agent/games") return Response.json({games:[{id:"orbit",centsPerHour:12}],instant:{available:true,centsPerHour:3}});
  if (path === "/pilot/overview") return Response.json({hourlyCents:12,...overview});
  return Response.json({id:"a".repeat(24),status:"ready",play:"https://x.dedi.games/"});
}});
const sent = (seen, path) => seen.find(([p]) => p === path)?.[1];

test("signed-in Instant launch sends the tier and a three-cent cap", async () => {
  const seen=[];
  await call("dedi_launch_server",account(seen),{access_token:"fixture",tier:"instant",source:"game",hours:2,private:true});
  const body=sent(seen,"/pilot/launch");
  assert.equal(body.tier,"instant"); assert.equal(body.maxCents,6); assert.equal(body.source,"game"); assert.equal(body.private,true);
});

test("Instant Orbit uses the room build of the demo", async () => {
  const seen=[];
  await call("dedi_launch_server",account(seen),{access_token:"fixture",tier:"instant"});
  assert.equal(sent(seen,"/pilot/launch").example,"orbit-instant");
});

test("Instant never silently becomes a dedicated server", async () => {
  const seen=[];
  assert.equal((await call("dedi_launch_server",account(seen),{tier:"instant"})).isError,true);
  assert.equal((await call("dedi_launch_server",account(seen),{access_token:"fixture",tier:"instant",resources:{cpu:4}})).isError,true);
  assert.equal((await call("dedi_launch_server",account(seen),{access_token:"fixture",tier:"cheap"})).isError,true);
  assert.equal(seen.length,0);
});

test("extension cap follows the server's own rate", async () => {
  const seen=[], games=[{id:"g",name:"big",expires:"x",centsPerHour:40}];
  await call("dedi_extend_server",account(seen,{games}),{access_token:"fixture",name:"big",hours:2});
  assert.equal(sent(seen,"/pilot/extend").maxCents,80);
});

test("server list keeps the private share link", async () => {
  const games=[{id:"g",name:"p",private:true,privatePlay:"https://g.dedi.games/?key=k"}];
  const r=await call("dedi_list_servers",account([],{games}),{access_token:"fixture"});
  assert.equal(r.structuredContent.servers[0].privatePlay,"https://g.dedi.games/?key=k");
});

test("Instant pricing uses the live Instant rate", async () => {
  const r=await call("dedi_pricing",account([]),{tier:"instant",hours:2});
  assert.equal(r.structuredContent.totalCents,6);
  assert.equal(r.structuredContent.x402.atomicUnits,"60000");
});

const rpc = async (path, body, env, headers = {}) => { const r = await worker.fetch(new Request("https://mcp.dedi.run" + path, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }) }), env); return { status: r.status, auth: r.headers.get("www-authenticate"), body: await r.json() }; };
const silent = { fetch() { throw Error("gateway should not be called"); } };

test("free rooms stay hidden until switched on", async () => {
  const names = async (env) => (await rpc("/mcp", { method: "tools/list" }, env)).body.result.tools.map((t) => t.name);
  assert.equal((await names({ GATEWAY: silent })).includes("dedi_publish_free"), false);
  assert.equal((await names({ GATEWAY: silent, FREE_ROOMS: "1" }))[0], "dedi_publish_free");
  assert.ok((await rpc("/mcp", { method: "tools/call", params: { name: "dedi_publish_free", arguments: { html: "x" } } }, { GATEWAY: silent })).body.error);
  const llms = async (env) => (await worker.fetch(new Request("https://mcp.dedi.run/llms.txt"), env)).text();
  assert.doesNotMatch(await llms({}), /dedi_publish_free/); assert.match(await llms({ FREE_ROOMS: "1" }), /dedi_publish_free/);
});

test("free publishing forwards the caller's network with the shared secret", async () => {
  const GATEWAY = { fetch(url, o) {
    assert.equal(url, "https://app.dedi.run/guest/rooms"); assert.equal(o.headers["x-dedi-client-ip"], "7.7.7.7"); assert.equal(o.headers["x-dedi-proxy"], "secret");
    return Response.json({ id: "a", play: "https://a.example/", claim_url: "https://app.dedi.run/#keep-room=a", expires: "soon" });
  } };
  const r = await rpc("/mcp", { method: "tools/call", params: { name: "dedi_publish_free", arguments: { html: "<p>x</p>" } } }, { GATEWAY, FREE_ROOMS: "1", MCP_PROXY_SECRET: "secret" }, { "cf-connecting-ip": "7.7.7.7" });
  assert.match(r.body.result.structuredContent.tell_the_user, /a\.example/);
});

test("the directory endpoint needs OAuth and has no wallet, checkout or token tools", async () => {
  const env = { OAUTH: "1", GATEWAY: { fetch(url, o) { return Response.json(o.headers.authorization === "Bearer dedi_cli_good" ? (url.endsWith("/v1/me") ? { owner: "x" } : { centsPerHour: 12, balance: 100, plans: {}, keep_url: "x", instant: { available: true, centsPerHour: 3 } }) : { error: "Session expired" }, { status: o.headers.authorization === "Bearer dedi_cli_good" || url.endsWith("/agent/games") ? 200 : 401 }); } } };
  for (const h of [{}, { authorization: "Bearer dedi_cli_old" }]) { const r = await rpc("/mcp/account", { method: "initialize" }, env, h); assert.equal(r.status, 401); assert.match(r.auth, /resource_metadata="https:\/\/mcp\.dedi\.run\/\.well-known\/oauth-protected-resource\/mcp\/account"/); }
  const meta = await (await worker.fetch(new Request("https://mcp.dedi.run/.well-known/oauth-protected-resource/mcp/account"), env)).json();
  assert.equal(meta.resource, "https://mcp.dedi.run/mcp/account"); assert.deepEqual(meta.authorization_servers, ["https://app.dedi.run"]);
  const auth = { authorization: "Bearer dedi_cli_good" };
  const { tools } = (await rpc("/mcp/account", { method: "tools/list" }, env, auth)).body.result;
  assert.ok(tools.length >= 12);
  assert.doesNotMatch(JSON.stringify(tools), /x402|USDC|wallet|access_token|server_token|dedi_sign_in|top.up|checkout|stripe/i);
  for (const t of tools) { assert.ok(t.title && t.name.length <= 64); assert.ok(t.annotations.readOnlyHint === true || t.annotations.destructiveHint === true, t.name); }
  assert.ok((await rpc("/mcp/account", { method: "tools/call", params: { name: "dedi_top_up" } }, env, auth)).body.error);
  for (const name of ["dedi_pricing", "dedi_get_started", "dedi_list_games", "dedi_list_web_builds"]) {
    if (name === "dedi_list_web_builds") continue;
    const r = await rpc("/mcp/account", { method: "tools/call", params: { name, arguments: { hours: 2 } } }, env, auth);
    assert.doesNotMatch(JSON.stringify(r.body), /x402|USDC|top.?up|keep_url|"plans":\{/i, name);
  }
  assert.equal((await rpc("/mcp/account", { method: "tools/list" }, { GATEWAY: silent }, { ...auth, accept: "application/json" })).status, 404);
});
