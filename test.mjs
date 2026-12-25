import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { compute, hash, idOf } from "./engine.mjs";
import { signed, matches, memo } from "./payments.mjs";
test("cached derived outputs match fresh computation", () => {
  for (const op of ["product", "relu", "square", "gram"]) {
    const s = { op, n: 64, seed: 43 };
    const { base, out } = compute(s);
    assert.deepEqual(compute(s, base).out, out);
    assert.notEqual(idOf(s), idOf({ ...s, seed: 45 }));
    out[0] ^= 1;
    assert.notEqual(hash(out), hash(compute(s).out));
  }
});
test("publisher signature binds price", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const address = new PublicKey(
    publicKey.export({ format: "der", type: "spki" }).subarray(-32),
  ).toBase58();
  const sig = sign(null, Buffer.from("price 100"), privateKey).toString(
    "base64",
  );
  signed(address, "price 100", sig);
  assert.throws(() => signed(address, "price 500", sig));
});
test("reject changed payments and failed transactions", () => {
  const invoice = { buyer: "a", owner: "b", price: 50, note: "id" };
  const tx = {
    meta: { err: null },
    transaction: {
      message: {
        accountKeys: [{ pubkey: "a", signer: true }],
        instructions: [
          {
            programId: "11111111111111111111111111111111",
            parsed: {
              type: "transfer",
              info: { source: "a", destination: "b", lamports: 50 },
            },
          },
          { programId: memo, parsed: "id" },
        ],
      },
    },
  };
  assert(matches(tx, invoice));
  for (const change of [
    { buyer: "x" },
    { owner: "x" },
    { price: 10 },
    { note: "other" },
  ])
    assert(!matches(tx, { ...invoice, ...change }));
  tx.meta.err = {};
  assert(!matches(tx, invoice));
});
test("unsigned retrieval uses exactly the invoice amount, recipient and memo", async () => {
  globalThis.window = {};
  const { transfer } = await import("./wallet.js");
  const buyer = PublicKey.unique().toString(),
    owner = PublicKey.unique().toString();
  const tx = transfer({
    buyer,
    owner,
    price: 12345,
    note: "memory:receipt",
    blockhash: PublicKey.unique().toString(),
  });
  assert.equal(tx.instructions.length, 2);
  const [pay, note] = tx.instructions;
  assert.equal(tx.feePayer.toString(), buyer);
  assert.equal(pay.keys[1].pubkey.toString(), owner);
  assert.equal(pay.data.readBigUInt64LE(4), 12345n);
  assert.equal(note.programId.toString(), memo);
  assert.equal(note.data.toString(), "memory:receipt");
  assert(tx.serializeMessage().length > 0);
});

import { report, purchase, verifyBurn, balance } from "./mining.mjs";
import { payouts, reserve, mint, terms, split } from "./public/economy.js";
test("four exact transfers, one invoice and no substitutions", async () => {
  globalThis.window = {};
  const { transfer } = await import("./wallet.js");
  const i = {
    owner: PublicKey.unique().toString(),
    buyer: PublicKey.unique().toString(),
    price: 10000000,
    plan: 1,
    note: "memory:test",
    blockhash: PublicKey.unique().toString(),
  };
  assert.throws(() => split(21));
  assert(terms("test", i.price, i.owner).includes(reserve));
  const tx = transfer(i);
  assert.deepEqual(
    tx.instructions.slice(0, 4).map((x) => Number(x.data.readBigUInt64LE(4))),
    [7000000, 1500000, 1000000, 500000],
  );
  assert(tx.serializeMessage().length < 1100);
  const instructions = payouts(i).map(([destination, lamports]) => ({
    programId: "11111111111111111111111111111111",
    parsed: {
      type: "transfer",
      info: { source: i.buyer, destination, lamports },
    },
  }));
  instructions.push({ programId: memo, parsed: i.note });
  const parsed = {
    meta: { err: null },
    transaction: {
      message: {
        accountKeys: [{ signer: true, pubkey: i.buyer }],
        instructions,
      },
    },
  };
  assert(matches(parsed, i));
  for (let j = 0; j < 4; j++) {
    const bad = structuredClone(parsed);
    bad.transaction.message.instructions[j].parsed.info.lamports++;
    assert(!matches(bad, i));
  }
  instructions[1].parsed.info.destination = i.buyer;
  assert(!matches(parsed, i));
});
test("paid earnings count separate purchases, discovery discounts repeated buyer and workload pairs", () => {
  const r = {
    id: "a",
    plan: 1,
    owner: "o",
    price: 100,
    s: { op: "product", n: 64 },
  };
  const t = { ...r, buyer: "b", verified: true, replicated: true, sig: "1" };
  const d = report(
    [r],
    [
      t,
      t,
      { ...t, sig: "2" },
      { ...t, buyer: "c", sig: "3", replicated: false },
      { ...t, buyer: "o", sig: "4" },
    ],
  );
  assert.deepEqual(d.totals, {
    publisher: 210,
    buyback: 45,
    storage: 30,
    treasury: 15,
  });
  assert.equal(d.rankings[0].unique, 2);
  assert.equal(d.rankings[0].reuses, 2);
  assert.equal(d.rankings[0].availability, 0.75);
  assert.equal(d.rankings[0].flops, 4 * 64 ** 3);
  assert.equal(balance(d, [{ spent: 20 }]).available, 25);
});
test("burn proof binds the exact MNEMO increase and swap memo", async () => {
  const programId = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const source = PublicKey.unique().toString();
  const tx = {
    transaction: {
      message: {
        accountKeys: [{ pubkey: reserve }, { pubkey: source }],
        instructions: [
          { programId: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4" },
          {
            programId: "11111111111111111111111111111111",
            parsed: {
              type: "transfer",
              info: { source: reserve, destination: "wrap", lamports: 500 },
            },
          },
        ],
      },
    },
    meta: {
      innerInstructions: [
        {
          instructions: [
            {
              programId,
              parsed: {
                type: "transferChecked",
                info: {
                  authority: reserve,
                  source: "wrap",
                  mint: "So11111111111111111111111111111111111111112",
                  tokenAmount: { amount: "500" },
                },
              },
            },
          ],
        },
      ],
      preTokenBalances: [{ accountIndex: 1, uiTokenAmount: { amount: "10" } }],
      postTokenBalances: [
        {
          mint,
          programId,
          owner: reserve,
          accountIndex: 1,
          uiTokenAmount: { amount: "123", decimals: 6 },
        },
      ],
    },
  };
  const q = { ...purchase(tx), swap: "test" };
  assert.equal(q.amount, "113");
  const { burnTx } = await import("./wallet.js");
  assert.equal(
    burnTx({ ...q, blockhash: source }).instructions[0].data.readBigUInt64LE(1),
    113n,
  );
  const burn = {
    transaction: {
      message: {
        instructions: [
          {
            programId,
            parsed: {
              type: "burnChecked",
              info: {
                account: source,
                mint,
                authority: reserve,
                tokenAmount: { amount: "113", decimals: 6 },
              },
            },
          },
          { programId: memo, parsed: "mnemo:test" },
        ],
      },
    },
  };
  verifyBurn(burn, q);
  assert.throws(() => verifyBurn(burn, { ...q, swap: "other" }));
  assert.throws(() => verifyBurn(burn, { ...q, amount: "112" }));
  tx.meta.postTokenBalances[0].mint = reserve;
  assert.throws(() => purchase(tx));
});

import { lineage, inputSeed } from "./public/lineage.js";
test("lineage follows real intermediates and counts each skipped multiply once", () => {
  const n = 64,
    seed = 42;
  const make = (op, cached) => {
    const s = { op, n, seed, version: 1 },
      c = compute(s, cached);
    return {
      s,
      id: idOf(s),
      base: idOf({ ...s, op: "product" }),
      mid: hash(c.base),
      digest: hash(c.out),
      state: cached ? "Intermediate hit" : "Computed",
    };
  };
  const bytes = compute({ op: "product", n, seed }).base;
  const a = make("product"),
    b = make("gram", bytes),
    c = make("relu", bytes),
    d = make("square");
  const x = lineage([a, b, c, b, d]);
  assert.equal(x.ranked.length, 1);
  assert.equal(x.ranked[0].records.length, 4);
  assert.equal(x.hits, 2);
  assert.equal(x.avoided, 4 * n ** 3);
  assert.equal(x.ranked[0].mid, a.digest);
  assert.equal(inputSeed(seed, "A"), 42);
  assert.equal(inputSeed(seed, "B"), 1515870832);
  assert.equal(lineage([d]).hits, 0);
  assert.equal(lineage([]).avoided, 0);
  assert.equal(lineage([{ ...a, mid: "different" }, b]).ranked.length, 2);
  assert.equal(
    lineage([{ ...a, base: "different" }, b]).ranked[0].records[0].id,
    b.id,
  );
});

import { execute as recall } from "./public/recall-worker.js";

test("Partial Recall verifies a shared product once and matches full execution", async () => {
  const n = 64, seed = 42;
  const s = {op:"product", n, seed};
  const bytes = compute(s).out;
  const record = {id:idOf(s), price:0, digest:hash(bytes)};
  const inputs = ["relu", "square"].map(op => ({op, seed}));
  for (const merge of ["add","subtract","multiply"]) {
    let calls = 0;
    const job = {n, inputs, merge, records:[record]};
    const result = await recall(job, async () => {
      calls++;
      return Uint8Array.from(bytes).buffer;
    });
    const cold = await recall({...job, records:[]});
    assert.equal(calls, 1);
    assert.equal(result.full-result.actual, n*n*(2*n-1));
    assert.equal(result.hash, cold.hash);
    assert.equal(result.hash, hash(result.out));
    const bad = await recall(job, async () => new ArrayBuffer(bytes.length));
    assert.equal(bad.actual, bad.full);
    assert.equal(bad.hash, cold.hash);
    assert.match(bad.trace[0].status, /failed/);
  }
});

test("Partial Recall excludes paid records and separates different seeds", async () => {
  const n = 64, merge = "add";
  const inputs = [11,12].map(seed => ({seed,op:"gram"}));
  const records = inputs.map((s,i) => ({
    id:idOf({...s,n}), price:i, digest:hash(compute({...s,n}).out)
  }));
  const calls = [];
  const result = await recall({n,merge,inputs,records}, async id=>{
    calls.push(id);
    return Uint8Array.from(compute({...inputs[0],n}).out).buffer;
  });
  assert.deepEqual(calls,[records[0].id]);
  assert.equal(result.hash, (await recall({n,merge,inputs,records:[]})).hash);
  assert.equal(result.full-result.actual, 2*n*n*(2*n-1));
});

import {fuse} from "./engine.mjs";
import {tree as fusionTree,verify as verifyFusion} from "./public/tree.js";
test("fusion verifies open sources, ordered identity and membership",async()=>{
  const n=64;
  const rows=[1,2,3,4].map(seed=>{
    const s={version:1,n,seed,op:"product"};
    const v=new Float32Array(n*n);
    v.fill(seed);
    const bytes=Buffer.from(v.buffer);
    return {s,id:idOf(s),digest:hash(bytes),bytes,price:0};
  });
  const inputs=rows.map(r=>r.id),job={version:2,n,op:"mean",inputs};
  const get=id=>rows.find(r=>r.id===id);
  const read=d=>rows.find(r=>r.digest===d).bytes;
  for(const [op,value] of Object.entries({sum:10,mean:2.5,hadamard:24,matmul:24*n**3})){
    const {out}=await fuse({...job,op},get,read);
    assert.equal(out.readFloatLE(0),value);
  }
  assert.notEqual(idOf(job),idOf({...job,inputs:[...inputs].reverse()}));
  const {out}=await fuse(job,get,read);
  const digest=hash(out);
  const index=await fusionTree([{id:idOf(job),s:job,digest,mid:digest,size:out.length,price:0,owner:null}]);
  assert(await verifyFusion(index.proof(0),index.root));
  await assert.rejects(fuse(job,get,()=>Buffer.alloc(4*n*n)),/verification/);
  await assert.rejects(fuse(job,id=>({...get(id),price:1}),read),/open records/);
  await assert.rejects(fuse({...job,n:128},get,read),/dimension/);
  await assert.rejects(fuse(job,()=>null,read),/open records/);
  await assert.rejects(fuse(job,id=>({...get(id),depth:8}),read),/depth/);
});

import { compile, executePlan, step } from './public/plan.js'
test('compiler shares intermediates, schedules independent products and preserves order',async()=>{
 const requests=['gram','relu','gram','square'].map((op,i)=>({op,seed:i===3?2:1}))
 const plan=await compile(64,requests,[],()=>assert.fail())
 assert.equal(plan.duplicates,1)
 assert.equal(plan.tasks.length,5)
 const lanes=new Set()
 const outputs=await executePlan(plan,(spec,base,lane)=>{lanes.add(lane);return step(spec,base)},2)
 assert.equal(lanes.size,2)
 assert.equal(plan.original-plan.optimized,plan.sharedSavings)
 outputs.forEach((t,i)=>assert.deepEqual(Buffer.from(t.out.buffer),compute({...requests[i],n:64}).out))
})
test('compiler verifies free records, prunes parents and recomputes invalid bytes',async()=>{
 const s={version:1,op:'gram',seed:2,n:64}
 const bytes=compute(s).out
 const record={id:idOf(s),digest:hash(bytes),price:0}
 const cached=await compile(64,[s,s],[record],()=>Uint8Array.from(bytes).buffer)
 assert.equal(cached.optimized,0)
 assert.equal(cached.tasks.length,1)
 assert.equal((await executePlan(cached,()=>assert.fail()))[0].hash,record.digest)
 for(const fetch of [()=>new ArrayBuffer(bytes.length),()=>new ArrayBuffer(3),()=>{throw Error()}]){
 const plan=await compile(64,[s,s],[record],fetch)
 assert(plan.tasks[1].fallback)
 assert.equal((await executePlan(plan,step))[0].hash,record.digest)
 }
 let fetched=false
 const paid=await compile(64,[s,s],[{...record,price:1}],()=>{fetched=true})
 assert(!fetched && paid.optimized>0)
})

import {evolve,audit as verifyEvolution} from './public/evolution-worker.js';
test('Evolution shares only matching products and detects altered history',async()=>{
 const s={n:64,seed:42,op:'product'};
 const root=await evolve(s,null,{id:idOf(s),digest:hash(compute(s).out),price:0});
 for(const op of ['gram','relu','square']){
  const r=await evolve({...s,op},root);
  assert.equal(r.output,hash(compute(r.s).out));
  assert.equal(r.saved,64*64*127);
  assert.equal(await verifyEvolution([root,r]),2);
  await assert.rejects(verifyEvolution([root,{...r,parent:null}]));
  await assert.rejects(verifyEvolution([root,{...r,output:'bad'}]));
 }
 assert.equal((await evolve({...s,seed:43},root)).saved,0);
 assert.equal((await evolve({...s,n:128},root)).diff,null);
 await assert.rejects(evolve(s,root));
 await assert.rejects(evolve(s,null,{price:1}));
 root.base[0]+=1;
 await assert.rejects(evolve({...s,op:'relu'},root));
});

import {root as forkRoot,branch as forkBranch,verify as verifyFork} from './public/fork-worker.js'
test('fork incremental edits agree with uncached transforms and reject altered ancestry', async()=>{
 const s={version:1,op:'product',n:64,seed:42}
 const bytes=Uint8Array.from(compute(s).out).buffer
 const record={s,id:idOf(s),digest:hash(Buffer.from(bytes))}
 const origin=await forkRoot(record,bytes)
 await assert.rejects(forkRoot(record,new ArrayBuffer(bytes.byteLength)))
 for(const op of ['square','gram','relu','identity']){
 const a=await forkBranch(origin,{op,index:3,value:-1})
 const edit={op,index:137,value:2.75}
 const b=await forkBranch(a,edit)
 const full=await forkBranch(a,edit,true)
 assert.deepEqual(b.out,full.out)
 assert.equal(b.count,op==='identity'?0:op==='relu'?1:127)
 const chain=[origin,a,b].map(x=>x.receipt)
 assert.equal(await verifyFork(origin,chain),b.receipt.revision)
 await assert.rejects(verifyFork(origin,[chain[0],chain[2]]))
 await assert.rejects(verifyFork(origin,[chain[0],chain[1],{...chain[2],output:'invalid'}]))
 }
})
test('fusion results can start a fork with a verified Float32 payload',async()=>{
 const s={version:2,n:64,op:'mean',inputs:['a'.repeat(64),'b'.repeat(64)]}
 const bytes=new ArrayBuffer(64*64*4)
 const r=await forkRoot({s,id:idOf(s),digest:hash(Buffer.from(bytes))},bytes)
 assert.equal((await forkBranch(r,{op:'relu',index:17,value:9})).out[17],9)
})

import { encode as packDelta, restore as restoreDelta } from "./public/delta.js";
test("Memory Delta preserves exact words across sparse and dense changes", async () => {
  const base = new Uint8Array(64*64*4);
  for (const count of [0,1,128,129,4096]) {
    const target = base.slice();
    new Float32Array(target.buffer).fill(-0,0,count);
    const patch = await packDelta(base,target);
    assert.equal(patch.length,69+Math.min(count*8,512+count*4));
    const {child,indices} = await restoreDelta(base,patch);
    assert.deepEqual(child,target);
    assert.equal(indices.length,count);
  }
});
test("Memory Delta rejects corruption, wrong parents and untrusted outputs", async () => {
  const base = new Uint8Array(64*64*4);
  const target = base.slice();
  target[8]=1;
  const patch=await packDelta(base,target);
  await assert.rejects(restoreDelta(target,patch),/Parent/);
  await assert.rejects(restoreDelta(base,patch,"0".repeat(64)),/Child/);
  await assert.rejects(restoreDelta(base,patch.slice(0,-1)));
  await assert.rejects(packDelta(base,new Uint8Array(128*128*4)));
  patch[73]=4;
  await assert.rejects(restoreDelta(base,patch),/Child/);
  patch[69]=255;patch[70]=255;
  await assert.rejects(restoreDelta(base,patch),/entry/);
});

import { unpack, differences } from "./public/history.js";
test("Time Machine restores sibling branches and rejects damaged archives",async()=>{
 const s={version:1,op:"product",n:64,seed:37};
 const bytes=Uint8Array.from(compute(s).out).buffer;
 const root=await forkRoot({s,id:idOf(s),digest:hash(Buffer.from(bytes))},bytes);
 const edit=async(parent,index)=>{
 const node=await forkBranch(parent,{index,op:"square",value:3});
 node.patch=await packDelta(new Uint8Array(parent.out.buffer),new Uint8Array(node.out.buffer));
 return node;
 };
 const a=await edit(root,1),b=await edit(a,2),c=await edit(a,3);
 const entries=[a,b,c].map(({receipt,patch})=>({receipt,patch}));
 const all=await unpack(root,entries);
 assert.deepEqual(all[2].out,b.out);
 assert.deepEqual(all[3].input,c.input);
 assert.ok(differences(b.out,c.out).count>0);
 assert.equal(await verifyFork(root,[root,a,c].map(n=>n.receipt)),c.receipt.revision);
 await assert.rejects(unpack(root,[b]));
 await assert.rejects(unpack(root,[a,a]));
 await assert.rejects(unpack(root,[{...a,receipt:{...a.receipt,value:99}}]));
 c.patch[75]^=1;
 await assert.rejects(unpack(root,entries));
});
