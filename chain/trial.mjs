import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {factory,replay,rpc} from './core.mjs'
import {idOf,hash,compute} from '../engine.mjs'
after(()=>rpc.destroy())
const s={op:'product',n:64,seed:17}
const r={s,id:idOf(s),digest:hash(compute(s).out),price:0}
test('recompute open records only',async()=>{
  assert.equal((await replay([r,{...r,price:1}])).length,1)
  await assert.rejects(replay([{...r,id:r.digest}]),/fingerprint/)
  await assert.rejects(replay([{...r,digest:r.id}]),/mismatch/)
})
test('contract guards and readback',async()=>{
  const c=await (await factory()).deploy()
  await c.waitForDeployment()
  const [a,b,d]=[1,2,3].map(n=>'0x'+hash(String(n)))
  await assert.rejects(c.connect(await rpc.getSigner(1)).record.staticCall(a,d,[]),/writer only/)
  await (await c.record(a,d,[])).wait()
  assert.equal(await c.result(a),d)
  await assert.rejects(c.record.staticCall(a,b,[]),/duplicate/)
  await assert.rejects(c.record.staticCall(d,a,[a,b]),/missing parent/)
  await assert.rejects(c.record.staticCall(d,a,[a,a]),/duplicate parent/)
  await (await c.record(b,d,[])).wait()
  await (await c.record(d,a,[a,b])).wait()
  assert.equal(await c.result(d),a)
})
