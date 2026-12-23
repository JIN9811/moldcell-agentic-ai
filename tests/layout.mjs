import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PICK,HOME,BASE,DROP,inverse} from '../src/robot.js'
import {FEED_START,ELBOW} from '../src/plant.js'
import {V} from '../src/geometry.js'
const geometry=JSON.parse(await readFile(new URL('../src/layout.json',import.meta.url)))
const baseline=geometry.baseline
const point=([x,z])=>V(x,0,z)
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const weighted=(outlet,turn,slots)=>5*(dist(outlet,turn)+dist(turn,PICK))+slots.reduce((a,p,i)=>a+dist(p,PICK)*[1,3,1][i],0)
const old=weighted(point(baseline.outlet),point(baseline.turn),[-1,0,1].map(i=>V(baseline.rack[0]+i*baseline.pitch,0,baseline.rack[1])))
const compact=weighted(FEED_START,ELBOW,DROP)
assert.ok(compact<old)
assert.ok(dist(PICK,DROP[1])<Math.min(dist(PICK,DROP[0]),dist(PICK,DROP[2])))
assert.ok(DROP[1].x+.397<BASE.x-.175)
assert.ok(DROP[1].z-.1625>PICK.z+.17)
let n=0
for(const drop of DROP){
 const above=drop.clone().add(V(0,.1,0))
 const route=[HOME,PICK,HOME.clone().add(V(0,.083,0)),above,drop,above,HOME]
 for(let i=1;i<route.length;i++){
  for(let f=0;f<=100;f++){
    const p=route[i-1].clone().lerp(route[i],f/100)
    assert(inverse(p).every(Number.isFinite))
    n++
  }
 }
}
console.log('PASS IK samples',n,'m per five products',old,compact,'reduction',1-compact/old)
