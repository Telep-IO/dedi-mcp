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
