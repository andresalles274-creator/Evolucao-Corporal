import test from 'node:test';
import assert from 'node:assert/strict';
import {parseScale,extractLogs} from '../bodyscan-capture.mjs';
const mac='AA:BB:CC:DD:EE:01';
function makeLog(){
 const head=Buffer.alloc(16);head.write('btsnoop\0');head.writeUInt32BE(1,8);head.writeUInt32BE(1002,12);
 const records=[head];let t=0n;
 function rec(b,flags){b=Buffer.from(b);let hdr=Buffer.alloc(24);hdr.writeUInt32BE(b.length,0);hdr.writeUInt32BE(b.length,4);hdr.writeUInt32BE(flags,8);hdr.writeBigUInt64BE(++t*1000n,16);records.push(hdr,b);}
 function conn(handle,addr){rec([4,0x3e,19,1,0,handle,0,0,0,...addr,0,0,0,0,0,0,0],1);}
 function att(handle,incoming,opcode,payload){
  const l2=[opcode,0x21,0,...payload],n=l2.length;
  rec([2,handle,0x20,n+4,0,n,0,4,0,...l2],incoming);
 }
 function frame(type){const f=new Uint8Array(20);f[1]=7;f[3]=type;f[19]=type%32;return f;}
 conn(1,[1,0xee,0xdd,0xcc,0xbb,0xaa]);conn(2,[2,0xee,0xdd,0xcc,0xbb,0xaa]);
 att(2,0,0x12,frame(0xb9));att(1,0,0x12,frame(0xb1));att(1,1,0x1b,frame(0xa2));att(1,1,0x1d,frame(0xa3));
 rec([4,5,4,0,1,0,19],1);
 att(1,0,0x12,frame(0xb2));
 return Buffer.concat(records);
}
test('only target connection, only protocol frames, excludes live and disconnected',()=>{
 const result=parseScale(makeLog(),mac);assert.equal(result.found,1);assert.equal(result.sessions[0].writes,1);assert.equal(result.sessions[0].results,1);
 assert.equal(result.sessions[0].packets.length,2);assert.match(result.sessions[0].packets[0].frame,/B1/);assert.doesNotMatch(JSON.stringify(result),/B9|B2/);
 assert.equal(parseScale(makeLog(),'00:00:00:00:00:00').found,0);
});
test('raw btsnoop accepted',async()=>{const file=new Blob([makeLog()]);const logs=await extractLogs(file);assert.equal(logs.length,1);assert.equal(parseScale(logs[0],mac).found,1);});
test('ZIP with a compressed Bluetooth log and unrelated system entry',async()=>{
 const {deflateRawSync}=await import('node:zlib');
 const parts=[],central=[];let offset=0;
 for(const [name,raw] of [['bugreport.txt',Buffer.from('private system report')],['FS/data/misc/bluetooth/logs/btsnoop_hci.log.filtered',makeLog()]]){
  const n=Buffer.from(name), data=deflateRawSync(raw), h=Buffer.alloc(30),c=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt32LE(data.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt32LE(data.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  parts.push(h,n,data);central.push(c,n);offset+=h.length+n.length+data.length;
 }
 const dir=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(2,8);e.writeUInt16LE(2,10);e.writeUInt32LE(dir.length,12);e.writeUInt32LE(offset,16);
 const logs=await extractLogs(new Blob([...parts,dir,e]));assert.equal(logs.length,1);assert.equal(parseScale(logs[0],mac).sessions[0].writes,1);
});
