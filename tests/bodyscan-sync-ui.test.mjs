import assert from 'node:assert/strict';
class El extends EventTarget {
  constructor(){super();this.value='';this.textContent='';this.checked=false;this.disabled=false;this.className='';}
  reportValidity(){return true}
  get valueAsNumber(){return Number(this.value)}
}
function frame(payload,sequence=0,fragment=0,length=payload.length){
  const b=new Uint8Array(20);b[0]=sequence;b[1]=length;b[2]=fragment;b.set(payload,3);b[19]=b.slice(3,19).reduce((s,v)=>s+v,0)&31;return b;
}
class Char extends EventTarget{
  constructor(){super();this.properties={write:true};this.writes=[];}
  emit(b){this.value=new DataView(b.buffer,b.byteOffset,b.byteLength);this.dispatchEvent(new Event('characteristicvaluechanged'));}
  async startNotifications(){if(this.start)this.start();return this;}
  async writeValueWithResponse(bytes){this.writes.push(bytes);if(this.writes.length===2&&respond)result.emit(frame([0xa0,1,0]));}
}
const ids=new Map(), get=id=>{if(!ids.has(id))ids.set(id,new El());return ids.get(id)};
globalThis.document=Object.assign(new EventTarget(),{getElementById:get,visibilityState:'visible'});
globalThis.window=new EventTarget();
let live,result,writer,dev,flags=0xB3711623,respond=true;
function device(){
  live=new Char();result=new Char();writer=new Char();dev=new EventTarget();
  result.start=()=>{const p=new Uint8Array(10);p[0]=0xa1;new DataView(p.buffer).setUint32(1,flags);result.emit(frame(p));};
  dev.gatt={connected:false,async connect(){this.connected=true;return this},async getPrimaryService(){return{async getCharacteristic(uuid){return uuid.includes('ffb1')?writer:uuid.includes('ffb2')?live:result}}},disconnect(){this.connected=false;dev.dispatchEvent(new Event('gattserverdisconnected'))}};
  return dev;
}
Object.defineProperty(globalThis,'navigator',{value:{bluetooth:{async requestDevice(){return device()}},clipboard:{async writeText(){}}},configurable:true});
await import('../bodyscan-sync/bodyscan-lab.mjs');
for(const [id,value] of Object.entries({age:'30',height:'170',sex:'female',mode:'athlete',reference:'70'}))get(id).value=value;
get('confirm').checked=true;
const read=()=>JSON.parse(get('tech').value);
const wait=async(check)=>{for(let i=0;i<450;i++){if(check())return;await new Promise(r=>setTimeout(r,10));}throw Error('timeout')};
get('form').dispatchEvent(new Event('submit',{cancelable:true}));
await wait(()=>get('status').textContent==='Perfil confirmado!');
assert.equal(get('main').className,'scan-ready');
live.emit(frame([0xa2,3,0x25,1,17,112,0]));
assert.equal(get('main').className,'scan-active');
assert.equal(writer.writes.length,2);assert.equal(read().device_verified,true);
assert.equal(writer.writes[0][3],0xb0);assert.equal(writer.writes[0][4],0);
assert.equal(writer.writes[1][3],0xba);assert.equal(writer.writes[1][0],1);assert.equal(read().identification_receipt.written,true);assert.equal(read().ack.accepted,true);
assert.equal(read().frames_written,1);
// Synthetic real-format result fragmented in two packets.
const payload=new Uint8Array(26);payload[0]=0xa3;payload[2]=1;payload[3]=17;payload[4]=112; // 70000 g
for(let i=0;i<10;i++){payload[6+i*2]=1;payload[7+i*2]=20+i;}
result.emit(frame(payload.slice(0,16),1,0,26));result.emit(frame(payload.slice(16),1,1,26));
await wait(()=>read().measurement_receipt?.written===true);
assert.equal(get('main').className,'result-view');assert.equal(get('value-weight').textContent,'70,00');
assert.equal(get('value-bmi').textContent,'24,2');
assert.equal(get('value-fat_percent').textContent,'—');
get('manual-fat_percent').value='20';get('manual-water_percent').value='55';get('manual-form').dispatchEvent(new Event('submit',{cancelable:true}));
assert.equal(get('value-fat_percent').textContent,'20');assert.equal(get('value-lean_percent').textContent,'80');assert.equal(get('value-fat_mass').textContent,'14');assert.equal(get('value-water_percent').textContent,'55');
assert.match(get('source-fat_percent').textContent,/Informado/);
assert.equal(get('value-skeletal_muscle_percent').textContent,'—');
assert.equal(read().weight_kg,70);assert.equal(read().raw_count,10);assert.equal(read().complete,true);
assert.equal(writer.writes.length,3);assert.equal(writer.writes[2][3],0xb0);assert.equal(writer.writes[2][4],1);
get('disconnect').dispatchEvent(new Event('click'));
assert.equal(get('confirm').checked,false);assert.equal(get('connect').disabled,false);
assert.equal(get('main').className,'result-view');
get('new-reading').dispatchEvent(new Event('click'));
assert.equal(get('main').className,'');assert.equal(get('value-weight').textContent,'—');
// A different device capability signature cannot trigger writes.
flags=0x80011000;get('confirm').checked=true;get('form').dispatchEvent(new Event('submit',{cancelable:true}));
await wait(()=>get('status').textContent==='Envio bloqueado');
assert.equal(writer.writes.length,0);assert.equal(read().device_verified,false);
assert.equal(get('confirm').checked,false);
// No confirmation must not ask the person to weigh or issue a new command.
flags=0xB3711623;respond=false;get('confirm').checked=true;get('form').dispatchEvent(new Event('submit',{cancelable:true}));
await wait(()=>get('status').textContent==='Perfil enviado, sem confirmação');
assert.equal(read().ack,null);assert.equal(writer.writes.length,2);assert.match(get('detail').textContent,/Não precisa subir/);
result.emit(frame([0xa0,1,0]));
await wait(()=>get('status').textContent==='Perfil confirmado!');
get('disconnect').dispatchEvent(new Event('click'));
console.log('Mock BLE test passed: BA, ACK, A3, wrong device, missing ACK, delayed ACK.');
