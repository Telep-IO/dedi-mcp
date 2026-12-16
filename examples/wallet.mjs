// Node 22+. An external signer supplies address and signTypedData (viem Account API).
// Signing authorizes a real transfer. This module never loads a private key.
import { createHash } from "node:crypto";
import { writeFile, readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
const origin = "https://app.dedi.run";
const url = origin+"/agent/custom";
const sha = value => createHash("sha256").update(value).digest("hex");
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const merchant = "0x9036ff40101eeff4cb8a377d59e9432819b5d420";
const request = (body, signature) => fetch(url, {
  method:"POST", redirect:"error", signal:AbortSignal.timeout(45000),
  headers:{"content-type":"application/json", ...(signature ? {"payment-signature":signature} : {})},
  body:JSON.stringify(body),
});

export async function quote(source, hours=1) {
  const r = await request({source,hours,tier:"vm"});
  if (r.status!==402) throw Error("Quote failed (HTTP "+r.status+")");
  return r.json();
}

export function validate(q,source,hours,maxCents) {
  const {order:o,accepts:[a]}=q;
  const cents=hours*12, now=Math.floor(Date.now()/1000);
  const nonce="0xded1402a"+sha(JSON.stringify([url,o.id,sha(source),hours,"vm",cents])).slice(8);
  if (!Number.isSafeInteger(hours) || hours<1 || hours>168 || !Number.isSafeInteger(maxCents) ||
      cents>maxCents || o.cents!==cents || o.hours!==hours || o.tier!=="vm" || o.sha256!==sha(source) ||
      !/^\d{10}-[a-f0-9]{32}$/.test(o.id) || o.nonce!==nonce || o.expires!==Number(o.id.slice(0,10)) ||
      o.expires<=now+10 || o.expires>now+310 || q.resource.url!==url || q.x402Version!==2 ||
      a.scheme!=="exact" || a.network!=="eip155:8453" || a.amount!==String(cents*10000) ||
      a.asset.toLowerCase()!==usdc || a.payTo.toLowerCase()!==merchant)
    throw Error("Expired order, changed terms or spending limit exceeded");
}

// Use a new, private file outside the project for each order. Reuse it to
// recover. Do not sign a new order after a timeout or failed boot.
export async function authorize({account,terms,source,hours,maxCents,file}) {
  const q=structuredClone(terms);
  validate(q,source,hours,maxCents);
  const {order,accepts:[accepted]}=q;
  const authorization={from:account.address,to:accepted.payTo,value:accepted.amount,
    validAfter:String(Math.floor(Date.now()/1000)-60), validBefore:String(order.expires), nonce:order.nonce};
  const signature=await account.signTypedData({
    domain:{name:"USD Coin",version:"2",chainId:8453,verifyingContract:accepted.asset},
    primaryType:"TransferWithAuthorization",
    types:{TransferWithAuthorization:[
      {name:"from",type:"address"},{name:"to",type:"address"},{name:"value",type:"uint256"},
      {name:"validAfter",type:"uint256"},{name:"validBefore",type:"uint256"},{name:"nonce",type:"bytes32"},
    ]}, message:authorization,
  });
  const header=Buffer.from(JSON.stringify({x402Version:2,resource:q.resource,accepted,payload:{signature,authorization}})).toString("base64");
  await writeFile(file,JSON.stringify({header,sha256:order.sha256,orderId:order.id,hours,maxCents}),{flag:"wx",mode:0o600});
}

export async function submit(file,source,{recoverOnly=false}={}) {
  const {header,sha256,orderId,hours,maxCents}=JSON.parse(await readFile(file,"utf8"));
  if (sha(source)!==sha256) throw Error("Source changed");
  const r=await request({source,hours,maxCents,orderId,tier:"vm",recoverOnly},header);
  const data=await r.json();
  if (!r.ok) throw Error("HTTP "+r.status+" "+(data.status || data.error)+" — keep the original order file");
  return data;
}

export async function waitForPlay(server) {
  const {id,token}=server;
  if(!/^[a-f0-9]{24}$/.test(id) || !token) throw Error("No server capability. Inspect order status.");
  let delay=2;
  for(let i=0;server.status==="provisioning" && i<450;i++){
    await sleep(delay*1000);
    const r=await fetch(origin+"/agent/servers/"+id,{headers:{authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!r.ok) throw Error("Status unavailable. Recover from original order.");
    delay=Math.min(30,Math.max(1,Number(r.headers.get("retry-after"))||2));
    server=await r.json();
  }
  if(server.status!=="running" || server.play!=="https://"+id+".dedi.games/") throw Error("Server is "+server.status);
  return server.play;
}
