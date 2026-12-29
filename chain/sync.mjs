import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {ZeroHash} from 'ethers'
import {factory,replay,rpc} from './core.mjs'
const db=new DatabaseSync('../data/registry.db',{readOnly:true})
const rows=db.prepare('SELECT record FROM entries ORDER BY rowid').all().map(r=>JSON.parse(r.record))
db.close()
const verified=await replay(rows)
if(!verified.length) throw Error('No open computations')
const f=await factory()
const file='data/deployment.json'
let c
if(existsSync(file)){
  c=f.attach(JSON.parse(readFileSync(file)).address)
  if(await c.writer()!==await f.runner.getAddress()) throw Error('Wrong writer')
}else{
  c=await f.deploy()
  await c.waitForDeployment()
  writeFileSync(file,JSON.stringify({address:c.target}))
}
let added=0
for(const r of verified){
  const id='0x'+r.id, digest='0x'+r.digest
  const prior=await c.result(id)
  if(prior===digest) continue
  if(prior!==ZeroHash) throw Error('Conflicting commitment')
  await (await c.record(id,digest,(r.s.inputs??[]).map(x=>'0x'+x))).wait()
  if(await c.result(id)!==digest) throw Error('Readback failed')
  added++
}
const events=await c.queryFilter(c.filters.Recorded(),0,'latest')
const receipts=verified.map(r=>{
  const e=events.find(e=>e.args.fingerprint==='0x'+r.id)
  return {...r,tx:e.transactionHash,block:e.blockNumber}
})
writeFileSync('data/receipts.tmp',JSON.stringify({chain:771907,address:c.target,receipts},null,2))
renameSync('data/receipts.tmp','data/receipts.json')
console.log({contract:c.target,verified:verified.length,added,head:await rpc.send('eth_blockNumber',[])})
rpc.destroy()
