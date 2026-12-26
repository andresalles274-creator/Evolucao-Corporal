import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFrame, ScaleDecoder, LIVE, RESULT } from '../bodyscan-lab.mjs';

function frame(length, fragment, payload) {
  const bytes = new Uint8Array(20);
  bytes.set([0x42, length, fragment]); bytes.set(payload, 3);
  bytes[19] = bytes.slice(3,19).reduce((s,x)=>s+x,0)&31;
  return bytes;
}
const weight = frame(7,0,[0xA2,3,0x25,0x01,0x11,0x70,0]);
const p = new Uint8Array(26);
p.set([0xA3,0x25,0x01,0x11,0x70,0]);
for(let i=0;i<10;i++) { const n=2000+i*150; p[6+i*2]=n>>8;p[7+i*2]=n&255; }
const first = frame(26,0,p.slice(0,16)), second = frame(26,1,p.slice(16));
test('synthetic stabilized weight in kg',()=>assert.deepEqual(new ScaleDecoder().receive(LIVE,weight),{kind:'weight',kg:70,stable:true}));
test('corrupt checksum and truncated frame rejected',()=>{const b=weight.slice();b[8]^=1;assert.equal(decodeFrame(b),null);assert.equal(decodeFrame(weight.slice(0,19)),null);});
test('two-fragment result and interleaved unrelated packet',()=>{const d=new ScaleDecoder();assert.equal(d.receive(RESULT,first,0),null);assert.equal(d.receive(RESULT,frame(10,0,[0xA1]),10),null);assert.deepEqual(d.receive(RESULT,second,20),{kind:'result',kg:70,raw:[200,215,230,245,260,275,290,305,320,335],validCount:10});});
test('missing or expired first fragment rejected',()=>{const d=new ScaleDecoder();assert.equal(d.receive(RESULT,second,0),null);d.receive(RESULT,first,10);assert.equal(d.receive(RESULT,second,3000),null);});
test('partial impedance not treated as complete',()=>{const d=new ScaleDecoder(), copy=p.slice();copy[6]=0;copy[7]=0;d.receive(RESULT,frame(26,0,copy.slice(0,16)),0);assert.equal(d.receive(RESULT,frame(26,1,copy.slice(16)),100).validCount,9);});
test('reset removes pending fragment',()=>{const d=new ScaleDecoder();d.receive(RESULT,first,0);d.reset();assert.equal(d.receive(RESULT,second,100),null);});
