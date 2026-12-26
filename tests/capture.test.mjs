import test from 'node:test';
import assert from 'node:assert/strict';
import {parseScale,extractLogs,decodeSnooz,findSnooz} from '../bodyscan-capture.mjs';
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
async function makeZip(entries){
 const {deflateRawSync}=await import('node:zlib');
 const parts=[],central=[];let offset=0;
 for(const [name,raw] of entries){
  const n=Buffer.from(name), data=deflateRawSync(raw), h=Buffer.alloc(30),c=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt32LE(data.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt32LE(data.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  parts.push(h,n,data);central.push(c,n);offset+=h.length+n.length+data.length;
 }
 const dir=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(dir.length,12);e.writeUInt32LE(offset,16);
 return new Blob([...parts,dir,e]);
}
test('ZIP with a compressed Bluetooth log and unrelated system entry',async()=>{
 const logs=await extractLogs(await makeZip([['bugreport.txt',Buffer.from('private system report')],['FS/data/misc/bluetooth/logs/btsnoop_hci.log.filtered',makeLog()]]));assert.equal(logs.length,1);assert.equal(parseScale(logs[0],mac).sessions[0].writes,1);
});
async function makeSnooz(version){
 const {deflateSync}=await import('node:zlib');
 const log=makeLog(),parts=[],header=Buffer.alloc(9);header[0]=version;
 for(let p=16;p<log.length;){
  const len=log.readUInt32BE(p+4),flags=log.readUInt32BE(p+8),type=log[p+24],h=Buffer.alloc(version===1?7:9);
  h.writeUInt16LE(len,0);if(version===2)h.writeUInt16LE(len,2);
  h.writeUInt32LE(1000,h.length-5);h[h.length-1]=type===4?0x10:flags&1?0x11:0x21;
  parts.push(h,log.subarray(p+25,p+24+len));p+=24+len;
 }
 return Buffer.concat([header,deflateSync(Buffer.concat(parts))]).toString('base64');
}
for(const version of [1,2])test('embedded BTSnooz v'+version+' in Android ZIP',async()=>{
 const data=await makeSnooz(version);
 const wrapped=data.match(/.{1,76}/g).join('\n');
 const report=Buffer.from('unrelated confidential text\n--- BEGIN:BTSNOOP_LOG_SUMMARY (test) ---\n'+wrapped+'\n--- END:BTSNOOP_LOG_SUMMARY ---\nmore unrelated details');
 const logs=await extractLogs(await makeZip([['bugreport-tablet-test.txt',report]]));
 assert.equal(logs.length,1);
 const result=parseScale(logs[0],mac);
 assert.equal(result.sessions[0].writes,1);assert.equal(result.sessions[0].results,1);
 assert.doesNotMatch(JSON.stringify(result),/confidential|unrelated/);
});
test('missing embedded marker returns safe error',async()=>{
 await assert.rejects(extractLogs(await makeZip([['bugreport-test.txt',Buffer.from('private text')]])),/textos examinados: 1/);
});

test('nonstandard application writes are retained only for target; truncated ACL is counted and omitted',()=>{
 const b=Buffer.from(makeLog());let changed=false;
 for(let p=16;p+24<b.length;){
  const n=b.readUInt32BE(p+4),q=p+24;
  if(b[q]===2&&b[q+1]===1&&b[q+9]===0x12&&b[q+15]===0xb1){
   b[q+n-1]^=0xff;changed=true;break;
  }
  p+=24+n;
 }
 assert.equal(changed,true);
 let s=parseScale(b,mac).sessions[0];assert.equal(s.writes,1);assert.equal(s.packets[0].checksum_20,false);assert.equal(s.counts.att_writes,1);
 for(let p=16;p+24<b.length;){
  const n=b.readUInt32BE(p+4),q=p+24;
  if(b[q]===2&&b[q+1]===1&&b[q+9]===0x12){b.writeUInt32BE(n+5,p);break;}
  p+=24+n;
 }
 s=parseScale(b,mac).sessions[0];assert.equal(s.writes,0);assert.equal(s.counts.acl_truncated,1);
});
