import assert from 'node:assert/strict';
import {createPair,captureReturn,normalizeResult,decodeInbox,saveInbox,reportPdf} from '../bodyscan-records.mjs';
const storage={map:new Map(),getItem(k){return this.map.get(k)||null},setItem(k,v){this.map.set(k,v)},removeItem(k){this.map.delete(k)}};
const coachId=crypto.randomUUID(),studentId=crypto.randomUUID(),other=crypto.randomUUID(),student={user_id:studentId,age:40,height_cm:175,gender:'male',is_active:true,full_name:'Synthetic test'};
const intent=createPair({coachId,student,mode:'athlete',reference:80},storage);
assert.match(intent,/package=com.evolucaocorporal.bodyscan.premium.integration/);
const p=JSON.parse(storage.getItem('ec.bodyscan.pair.v1'));
const data={source:'BodyScan 360',algorithm_wire:37,raw_count:10,profile:p.profile,complete:true,device_verified:true,ack:true,receipt:true,engine:true,measured_at:new Date().toISOString(),metrics:{weight:{value:80,source:'Bluetooth'},bmi:{value:80/1.75**2,source:'Calculado: peso e altura do perfil'},fat_percent:{value:25,source:'Motor local RelaxFit · em validação'}}};
const row=normalizeResult(data,p);assert.equal(row.user_id,studentId);assert.equal(row.validation,'experimental');assert.equal(row.metrics.water_percent,undefined);
for(const bad of [{...data,complete:false},{...data,receipt:false},{...data,profile:{...p.profile,mode:'normal'}},{...data,metrics:{...data.metrics,fat_percent:{value:60,source:'Informado'}}}])assert.throws(()=>normalizeResult(bad,p));
assert.throws(()=>normalizeResult(data,{...p,created:p.created-7200000}));
const key=await crypto.subtle.importKey('raw',Buffer.from(p.key,'base64url'),'AES-GCM',false,['encrypt']),iv=crypto.getRandomValues(new Uint8Array(12));
const cipher=Buffer.from(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(p.id)},key,new TextEncoder().encode(JSON.stringify(data)))).toString('base64url');
const hash='#ec_bodyscan='+p.id+'.'+Buffer.from(iv).toString('base64url')+'.'+cipher;
let stripped=false;
assert(captureReturn({storage,location:{hash,pathname:'/',search:''},history:{replaceState(){stripped=true}}}));assert(stripped);
await assert.rejects(()=>decodeInbox({storage,coachId:other,students:[student]}));await assert.rejects(()=>decodeInbox({storage,coachId,students:[]}));
const valid=await decodeInbox({storage,coachId,students:[student]});assert.equal(valid.user_id,studentId);
let inserted=null;
const db={from(name){assert.equal(name,'bodyscan_assessments');return {insert(row){inserted=row;return {select(){return {single:async()=>({data:{id:row.id,user_id:row.user_id}})}}}}}}};
const saved=await saveInbox({db,coachId,students:[student],storage});assert.equal(saved.id,p.id);assert.equal(inserted.user_id,studentId);assert.equal(storage.map.size,0);assert.equal(await saveInbox({db,coachId,students:[student],storage}),null);
console.log('Pairing, profile lock, encrypted return, role binding, incomplete data and idempotent cleared inbox: passed.');

for(const simple of [false,true]){const pdf=reportPdf(row,student,simple);assert.equal(Buffer.from(pdf).subarray(0,8).toString(),'%PDF-1.4');assert(Buffer.from(pdf).toString('latin1').endsWith('%%EOF\n'));}
console.log('Both direct PDF layouts: passed.');
