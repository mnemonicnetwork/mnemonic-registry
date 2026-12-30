import {readFileSync} from 'node:fs'
import {ContractFactory,JsonRpcProvider} from 'ethers'
import solc from 'solc'
import {spec,idOf,compute,fuse,hash} from '../engine.mjs'

export async function replay(rows) {
  const records=new Map(), outputs=new Map()
  for(const row of rows){
    if(row.price!==0) continue
    const s=spec(row.s)
    if(idOf(s)!==row.id || records.has(row.id)) throw Error('Invalid fingerprint')
    const {out,depth}=s.version===2
      ? await fuse(s,id=>records.get(id),digest=>outputs.get(digest))
      : compute(s)
    if(hash(out)!==row.digest) throw Error('Output mismatch')
    records.set(row.id,{id:row.id,s,depth,price:0,digest:row.digest})
    outputs.set(row.digest,out)
  }
  return [...records.values()]
}

export const rpc=new JsonRpcProvider('http://127.0.0.1:18545')
export async function factory(){
  if(await rpc.send('eth_chainId',[])!== '0x'+(771907).toString(16) ||
     !(await rpc.send('web3_clientVersion',[])).toLowerCase().includes('anvil')) throw Error('Expected local Anvil')
  return compile('shanghai',await rpc.getSigner(0))
}
export function compile(evmVersion,signer){
  const build=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',
    sources:{'Memory.sol':{content:readFileSync(new URL('./Memory.sol',import.meta.url),'utf8')}},
    settings:{evmVersion,outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})))
  if(!build.contracts) throw Error(JSON.stringify(build.errors))
  const c=build.contracts['Memory.sol'].Memory
  return new ContractFactory(c.abi,c.evm.bytecode.object,signer)
}
