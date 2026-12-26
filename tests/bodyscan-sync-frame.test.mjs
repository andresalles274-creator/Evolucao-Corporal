import assert from 'node:assert/strict';
import {encodeActiveProfile,decodeDeviceCapabilities,decodeProfileAck,encodeReceipt} from '../bodyscan-sync/bodyscan-lab.mjs';
const sample={age:30,heightCm:170,sex:'female',mode:'athlete',slot:8,userId:123456,nickname:'Teste',
  weightKg:70,targetKg:70,sequence:42,timestamp:1700000000,offsetSeconds:-10800,
  features:{impedance:true,balance:false,heartRate:false,gravity:false,baby:false,smallItems:false}};
const frames=encodeActiveProfile(sample);
assert.equal(frames.length,2);
assert.equal(frames[0][0],42);
assert.equal(frames[0][1],25);
assert.equal(frames[1][2],1);
const body=Uint8Array.from([...frames[0].slice(3,19),...frames[1].slice(3,12)]);
assert.equal(body[0],0xB8);
const v=new DataView(body.buffer);
assert.equal(v.getUint32(1),1700000000);
assert.equal(v.getUint16(5),0x80b4);
assert.equal(body[7],8); assert.equal(body[8],170);
assert.equal(v.getUint16(9),0x8000|7000); assert.equal(body[11],30);
assert.equal(v.getUint16(12),7000); assert.equal(body[14],1);
assert.equal(v.getUint32(15),123456);
assert.equal(body[19],5); assert.equal(new TextDecoder().decode(body.slice(20)),'Teste');
for (const f of frames) assert.equal(f[19],f.slice(3,19).reduce((s,b)=>s+b,0)&31);
assert.throws(()=>encodeActiveProfile({...sample,slot:0}));
assert.throws(()=>encodeActiveProfile({...sample,features:{impedance:true}}));
assert.throws(()=>encodeActiveProfile({...sample,slot:undefined}));
const a=new Uint8Array(20); a[1]=10; a[3]=0xa1;new DataView(a.buffer).setUint32(4,0x80011000);
a[19]=a.slice(3,19).reduce((s,b)=>s+b,0)&31;
assert.deepEqual(decodeDeviceCapabilities(a),{supportsUserInfo:true,maxUsers:8,protocolV2:true,flags:0x80011000,sequence:0});
assert.equal(decodeDeviceCapabilities(a.slice(0,19)),null);
console.log('Synthetic frame checks passed. No device communication was attempted.');

const ack=new Uint8Array(20); ack[1]=3; ack[3]=0xa0; ack[4]=42; ack[5]=0; ack[19]=ack.slice(3,19).reduce((s,b)=>s+b,0)&31;
assert.deepEqual(decodeProfileAck(ack,42),{sequence:42,state:0,accepted:true});
assert.equal(decodeProfileAck(ack,41),null);
ack[5]=1; assert.equal(decodeProfileAck(ack,42),null); // checksum invalid
ack[19]=(ack[19]+1)&31; assert.equal(decodeProfileAck(ack,42).accepted,false);

const receipt=encodeReceipt(0,77);
assert.deepEqual(Array.from(receipt.slice(0,6)),[0,3,0,0xb0,77,0]);
assert.equal(receipt[19],(0xb0+77)&31);
assert.throws(()=>encodeReceipt(0,256));
