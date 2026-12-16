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
