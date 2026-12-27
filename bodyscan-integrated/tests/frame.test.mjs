import assert from 'node:assert/strict';
import {ScaleDecoder,RESULT} from '../assets/bodyscan-sync/bodyscan-lab.mjs';
function frame(p,frag){let x=new Uint8Array(20);x.set([8,26,frag]);x.set(p,3);x[19]=x.slice(3,19).reduce((s,b)=>s+b,0)&31;return x}
const payload=new Uint8Array(26);payload[0]=0xa3;payload[1]=18;
const packed=70000 | 2<<18 | 3<<21;payload[2]=(packed>>16)&255;payload[3]=(packed>>8)&255;payload[4]=packed&255;
for(let i=0;i<10;i++){const n=250+i*10;payload[6+i*2]=n>>8;payload[7+i*2]=n&255}
const d=new ScaleDecoder();assert.equal(d.receive(RESULT,frame(payload.slice(0,16),0)),null);
const r=d.receive(RESULT,frame(payload.slice(16),1));assert.equal(r.kg,70);assert.equal(r.algorithmWire,18);assert.equal(r.raw.length,10);assert.equal(r.raw[9],34);assert.equal(r.validCount,10);
console.log('A3 algorithm id, packed weight, impedance and reassembly passed.');
