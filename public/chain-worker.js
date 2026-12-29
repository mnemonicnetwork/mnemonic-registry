import {matrix,multiply} from './math.js'
async function digest(bytes){
 const hash=await crypto.subtle.digest('SHA-256',bytes)
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
}
self.onmessage=async({data})=>{
 const results=new Map()
 for(const [i,r] of data.entries()){
 try{
 const {version,op,n,seed,inputs}=r.s
 if(![64,128,256,512].includes(n)||results.has(r.id)||await digest(new TextEncoder().encode(JSON.stringify(r.s)))!==r.id)throw Error()
 let out
 if(version===1 && ['product','relu','gram','square'].includes(op)){
 const a=multiply(matrix(n,seed),matrix(n,seed^0x5a5a5a5a),n)
 out=op==='product'?a:op==='relu'?a.map(x=>Math.max(0,x)):multiply(a,a,n,op==='gram')
 }else if(version===2 && ['mean','sum','hadamard','matmul'].includes(op)){
 const values=inputs.map(id=>results.get(id))
 if(values.length<2||values.length>4||values.some(v=>v?.length!==n*n)) throw Error()
 out=op==='matmul'?values.reduce((a,b)=>multiply(a,b,n)):values[0].map((x,j)=>{
 for(const a of values.slice(1))x=op==='hadamard'?x*a[j]:x+a[j]
 return op==='mean'?x/values.length:x
 })
 }else throw Error()
 if(await digest(out)!==r.digest)throw Error()
 results.set(r.id,out);self.postMessage({i})
 }catch{self.postMessage({error:'Verification failed at block '+r.block});return}
 }
}
