import {test} from 'node:test';
import assert from 'node:assert/strict';
test('simulated connection, data reception and disconnect', async()=>{
 const elements = {};
 class Element extends EventTarget { textContent=''; hidden=false; disabled=false; src=''; }
 for(const id of ['connect','disconnect','status','weight','detail','body-image','raw','result'])elements[id]=new Element();
 globalThis.document={getElementById:id=>elements[id]};
 const chars={};let requests=0;
 class Characteristic extends EventTarget{
  async startNotifications(){return this;}
  emit(len,frag,payload){const b=new Uint8Array(20);b.set([0,len,frag]);b.set(payload,3);b[19]=b.slice(3,19).reduce((a,v)=>a+v,0)&31;this.value=new DataView(b.buffer);this.dispatchEvent(new Event('characteristicvaluechanged'));}
 }
 class Device extends EventTarget{
  gatt={connected:false,connect:async()=>{this.gatt.connected=true;return this.gatt;},disconnect:()=>{this.gatt.connected=false;this.dispatchEvent(new Event('gattserverdisconnected'));},getPrimaryService:async()=>({getCharacteristic:async uuid=>chars[uuid]=new Characteristic()})};
 }
 const device=new Device();
 Object.defineProperty(globalThis.navigator,'bluetooth',{configurable:true,value:{requestDevice:async()=>{requests++;return device;}}});
 const {LIVE,RESULT}=await import('../bodyscan-lab.mjs');
 elements.connect.dispatchEvent(new Event('click'));
 await new Promise(r=>setImmediate(r));
 assert.equal(requests,1);
 assert.equal(elements.status.textContent,'Conectada • pronta para medir');
 chars[LIVE].emit(7,0,[0xA2,3,0x25,1,17,112,0]);
 const p=new Uint8Array(26);p.set([0xA3,0x25,1,17,112,0]);for(let i=0;i<10;i++){p[6+2*i]=8;p[7+2*i]=i;}
 chars[RESULT].emit(26,0,p.slice(0,16));chars[RESULT].emit(26,1,p.slice(16));
 assert.equal(elements.status.textContent,'Dados recebidos!');
 assert.equal(elements.weight.textContent,'70,00');
 assert.equal(elements.raw.textContent,'10 de 10');
 chars[LIVE].emit(7,0,[0xA2,1,0x25,0,0,0,0]);
 assert.equal(elements.weight.textContent,'70,00');
 elements.disconnect.dispatchEvent(new Event('click'));
 assert.equal(elements.status.textContent,'Teste registrado na tela');
 assert.equal(elements.weight.textContent,'70,00');
 assert.equal(device.gatt.connected,false);
});
