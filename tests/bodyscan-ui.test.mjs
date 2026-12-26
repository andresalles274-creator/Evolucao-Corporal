import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('live page: connection, full result, preservation, explicit new session and partial result', async()=>{
 const elements = {};
 class Element extends EventTarget { textContent=''; hidden=false; disabled=false; src=''; className=''; value=''; open=false; focus(){} select(){} }
 const markup=readFileSync(new URL('../bodyscan-lab.html',import.meta.url),'utf8');
 for(const [,id] of markup.matchAll(/\bid="([^"]+)"/g))elements[id]=new Element();
 const document=new EventTarget(); document.getElementById=id=>elements[id];document.body={dataset:{}};document.visibilityState='visible'; globalThis.document=document;
 globalThis.window=new EventTarget();
 const chars={};let requests=0,copied='',cancel=false,locks=0,releases=0;
 class Characteristic extends EventTarget{
  async startNotifications(){return this;}
  emit(len,frag,payload){const b=new Uint8Array(20);b.set([0,len,frag]);b.set(payload,3);b[19]=b.slice(3,19).reduce((a,v)=>a+v,0)&31;this.value=new DataView(b.buffer);this.dispatchEvent(new Event('characteristicvaluechanged'));}
 }
 class Device extends EventTarget{
  gatt={connected:false,connect:async()=>{this.gatt.connected=true;return this.gatt;},disconnect:()=>{this.gatt.connected=false;this.dispatchEvent(new Event('gattserverdisconnected'));},getPrimaryService:async()=>({getCharacteristic:async uuid=>chars[uuid]=new Characteristic()})};
 }
 const device=new Device();
 Object.defineProperty(globalThis.navigator,'bluetooth',{configurable:true,value:{requestDevice:async()=>{requests++;if(cancel)throw new DOMException('cancel','NotFoundError');return device;}}});
 Object.defineProperty(globalThis.navigator,'clipboard',{configurable:true,value:{writeText:async text=>{copied=text;}}});
 Object.defineProperty(globalThis.navigator,'wakeLock',{configurable:true,value:{request:async()=>{locks++;const lock=new EventTarget();lock.release=async()=>{releases++;lock.dispatchEvent(new Event('release'));};return lock;}}});
 const {LIVE,RESULT,validateProfile,calculateBMI}=await import('../bodyscan-lab.mjs');
 const tick=()=>new Promise(r=>setImmediate(r));
 const start=async()=>{elements.connect.dispatchEvent(new Event('click'));await tick();};
 const resultPacket=(partial=false)=>{
  const p=new Uint8Array(26);p.set([0xA3,0x25,1,17,112,0]);for(let i=0;i<10;i++){p[6+2*i]=8;p[7+2*i]=i;}
  if(partial){p[6]=0;p[7]=0;}
  chars[RESULT].emit(26,0,p.slice(0,16));chars[RESULT].emit(26,1,p.slice(16));
 };
 assert.equal(validateProfile({age:0,heightCm:175,sex:'male',mode:'normal'}),null);
 assert.equal(validateProfile({age:30,heightCm:0,sex:'male',mode:'normal'}),null);
 assert.equal(validateProfile({age:30,heightCm:175,sex:'male',mode:''}),null);
 assert.equal(calculateBMI(70,null),null);
 elements['profile-age'].value='30';elements['profile-height'].value='175';elements['profile-sex'].value='male';elements['profile-mode'].value='normal';
 elements['profile-form'].dispatchEvent(new Event('submit',{cancelable:true}));
 assert.match(elements['profile-state'].textContent,/Perfil local confirmado/);
 await start();
 assert.equal(elements['profile-save'].disabled,true);
 assert.equal(elements['bmi-row'].hidden,true);
 assert.equal(requests,1);assert.equal(locks,1);
 assert.equal(elements.status.textContent,'Conectada • pronta para medir');
 chars[LIVE].emit(7,0,[0xA2,1,0x25,0,0,10,0]); assert.equal(document.body.dataset.phase,'ready');
 chars[LIVE].emit(7,0,[0xA2,1,0x25,1,17,100,0]);assert.equal(document.body.dataset.phase,'weighing');
 chars[LIVE].emit(7,0,[0xA2,3,0x25,1,17,112,0]);assert.equal(document.body.dataset.phase,'stable');
 chars[LIVE].emit(7,0,[0xA2,1,0x25,0,0,0,0]);assert.equal(elements.weight.textContent,'70,00');
 resultPacket();
 assert.equal(elements.status.textContent,'Dados recebidos!');assert.equal(document.body.dataset.phase,'complete');
 assert.equal(elements.weight.textContent,'70,00');assert.equal(elements.raw.textContent,'10 de 10');
 assert.equal(elements['bmi-value'].textContent,'22,9');assert.equal(elements['bmi-row'].hidden,false);
 assert.equal(JSON.parse(elements.technical.value).raw_values.length,10);assert.equal(JSON.parse(elements.technical.value).profile,undefined);
 elements.copy.dispatchEvent(new Event('click'));await tick();assert.equal(JSON.parse(copied).weight_kg,70);
 chars[LIVE].emit(7,0,[0xA2,1,0x25,0,0,0,0]);assert.equal(elements.weight.textContent,'70,00');
 device.gatt.disconnect();await tick();
 assert.equal(elements.status.textContent,'Leitura recebida');assert.equal(elements.weight.textContent,'70,00');assert.equal(releases,1);
 assert.equal(elements['profile-save'].disabled,false);
 elements['profile-height'].value='160';elements['profile-height'].dispatchEvent(new Event('input'));
 elements['profile-form'].dispatchEvent(new Event('submit',{cancelable:true}));
 assert.equal(elements['bmi-value'].textContent,'22,9');
 cancel=true;await start();assert.equal(elements.weight.textContent,'70,00');assert.equal(elements.status.textContent,'Leitura recebida');
 cancel=false;await start();assert.equal(elements['bmi-row'].hidden,true);assert.equal(elements.weight.textContent,'—');assert.equal(elements.result.hidden,true);
 resultPacket(true);assert.equal(elements['bmi-value'].textContent,'27,3');assert.equal(elements.raw.textContent,'9 de 10');assert.equal(JSON.parse(elements.technical.value).complete,false);
 elements.disconnect.dispatchEvent(new Event('click'));await tick();
 assert.equal(elements.status.textContent,'Leitura incompleta');assert.equal(document.body.dataset.phase,'incomplete');assert.equal(elements.weight.textContent,'70,00');
 assert.equal(device.gatt.connected,false);
 await start();chars[LIVE].emit(7,0,[0xA2,3,0x25,1,17,112,0]);device.gatt.disconnect();await tick();
 assert.equal(elements.status.textContent,'Leitura incompleta');assert.equal(elements.weight.textContent,'70,00');
});
