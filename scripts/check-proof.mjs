import {readFileSync} from 'node:fs'
import {verify} from '../public/tree.js'
const [, ,file,root]=process.argv
if(!file||!root)throw Error('Pass the proof file and a separately saved snapshot root')
if(!await verify(JSON.parse(readFileSync(file,'utf8')),root))throw Error('Proof mismatch')
console.log('Manifest included in snapshot',root)
