// Experimental, independently implemented frame encoder. No hardware I/O.
// Inputs must be explicitly chosen; never infer an occupied profile slot.
export function encodeActiveProfile({
  age, heightCm, sex, mode, slot, userId, nickname, weightKg, targetKg,
  sequence, timestamp, offsetSeconds, features
}) {
  const requireInt = (value, min, max, name) => {
    if (!Number.isInteger(value) || value < min || value > max) throw Error(name);
  };
  requireInt(age, 18, 120, 'idade');
  requireInt(heightCm, 100, 250, 'altura');
  requireInt(slot, 1, 8, 'posição');
  requireInt(userId, 1, 0xffffffff, 'ID de perfil');
  requireInt(sequence, 0, 255, 'sequência');
  requireInt(timestamp, 0, 0xffffffff, 'horário');
  requireInt(offsetSeconds, -50400, 50400, 'fuso');
  if (!['male','female'].includes(sex) || !['normal','athlete'].includes(mode)) throw Error('perfil');
  for (const [v,label] of [[weightKg,'peso'],[targetKg,'peso de referência']]) {
    if (!Number.isFinite(v) || v < 1 || v > 300) throw Error(label);
  }
  if (typeof nickname !== 'string') throw Error('apelido');
  const name = new TextEncoder().encode(nickname.trim());
  if (!name.length || name.length > 16) throw Error('apelido deve ter de 1 a 16 bytes');
  if (!features || Object.keys(features).some(k=>!['impedance','balance','heartRate','gravity','baby','smallItems'].includes(k)) ||
      ['impedance','balance','heartRate','gravity','baby','smallItems'].some(k=>typeof features[k]!=='boolean')) throw Error('funções');
  const minutes = Math.floor(Math.abs(offsetSeconds)/60);
  const timezone = minutes | (offsetSeconds < 0 ? 0x8000 : 0);
  const input = new Uint8Array(20+name.length);
  const view = new DataView(input.buffer);
  input[0]=0xB8;
  view.setUint32(1,timestamp,false);
  view.setUint16(5,timezone,false);
  input[7]=slot;
  input[8]=heightCm;
  view.setUint16(9,Math.round(weightKg*100)|(mode==='athlete'?0x8000:0),false);
  input[11]=age|(sex==='male'?0x80:0);
  view.setUint16(12,Math.round(targetKg*100),false);
  input[14]=(features.impedance?1:0)|(features.balance?2:0)|(features.heartRate?4:0)|
    (features.gravity?8:0)|(features.baby?16:0)|(features.smallItems?32:0);
  // UID uses 4 bytes, followed by 1 byte length and UTF-8 nickname.
  const body = input;
  view.setUint32(15,userId,false);
  body[19]=name.length;
  body.set(name,20);
  const frames=[];
  for(let i=0;i<Math.ceil(body.length/16);i++){
    const frame=new Uint8Array(20);
    frame[0]=sequence; frame[1]=body.length; frame[2]=i;
    frame.set(body.subarray(i*16,(i+1)*16),3);
    frame[19]=frame.subarray(3,19).reduce((sum,b)=>sum+b,0)&31;
    frames.push(frame);
  }
  return frames;
}

export function decodeDeviceCapabilities(frame) {
  if (!(frame instanceof Uint8Array) || frame.length!==20 || frame[1]!==10 || frame[2]!==0 || frame[3]!==0xA1 ||
     (frame.slice(3,19).reduce((s,b)=>s+b,0)&31)!==(frame[19]&31)) return null;
  const flags=new DataView(frame.buffer,frame.byteOffset,frame.byteLength).getUint32(4,false);
  return {supportsUserInfo: Boolean(flags & 0x1000), maxUsers:(flags>>>13)&31, protocolV2:Boolean(flags>>>31), flags, sequence:frame[0]};
}

export function decodeProfileAck(frame, sequence) {
  if (!(frame instanceof Uint8Array) || frame.length!==20 || frame[1]!==3 || frame[2]!==0 || frame[3]!==0xA0 ||
     (frame.slice(3,19).reduce((s,b)=>s+b,0)&31)!==(frame[19]&31) || frame[4]!==sequence) return null;
  return {sequence, state:frame[5], accepted:frame[5]===0};
}

// Transport-level acknowledgement of a validated inbound package. It has no
// profile fields and does not change a stored user, measurement or setting.
export function encodeReceipt(sequence, receivedSequence) {
  for (const n of [sequence,receivedSequence]) if (!Number.isInteger(n)||n<0||n>255) throw Error('sequência');
  const f=new Uint8Array(20);
  f.set([sequence,3,0,0xB0,receivedSequence,0]);
  f[19]=f.slice(3,19).reduce((sum,b)=>sum+b,0)&31;
  return f;
}
export const SERVICE = '0000ffb0-0000-1000-8000-00805f9b34fb';
export const LIVE = '0000ffb2-0000-1000-8000-00805f9b34fb';
export const RESULT = '0000ffb3-0000-1000-8000-00805f9b34fb';

export function decodeFrame(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 20) return null;
  const checksum = bytes.slice(3, 19).reduce((sum, byte) => sum + byte, 0) & 31;
  if (checksum !== bytes[19]) return null;
  return { sequence:bytes[0], length: bytes[1], fragment: bytes[2], payload: bytes.slice(3, 19) };
}

const gramsAt = (p, i) => (p[i] * 65536 + p[i + 1] * 256 + p[i + 2]);
const plausible = grams => grams >= 0 && grams <= 300000;

export class ScaleDecoder {
  pending = null;
  reset() { this.pending = null; }
  receive(channel, bytes, now = Date.now()) {
    if (this.pending && now - this.pending.at > 2500) this.pending = null;
    const f = decodeFrame(bytes);
    if (!f) return null;
    const p = f.payload;
    if (channel === LIVE && f.length === 7 && f.fragment === 0 && p[0] === 0xA2) {
      const grams = gramsAt(p, 3);
      if (!plausible(grams) || ![1, 3].includes(p[1])) return null;
      return { kind: 'weight', kg: grams / 1000, stable: p[1] === 3 };
    }
    if (channel !== RESULT || f.length !== 26) return null;
    if (f.fragment === 0 && p[0] === 0xA3) {
      this.pending = { bytes: p, at: now, sequence:f.sequence };
      return null;
    }
    if (f.fragment !== 1 || !this.pending || this.pending.sequence!==f.sequence) return null;
    const payload = new Uint8Array(26);
    payload.set(this.pending.bytes);
    payload.set(p.slice(0, 10), 16);
    this.pending = null;
    const grams = gramsAt(payload, 2);
    if (!plausible(grams) || grams === 0) return null;
    const raw = Array.from({length: 10}, (_, i) => (payload[6 + i * 2] * 256 + payload[7 + i * 2]) / 10);
    return {kind:'result', sequence:f.sequence, kg: grams / 1000, raw, validCount: raw.filter(x => x > 0).length};
  }
}


if (typeof document !== "undefined") {
const WRITE='0000ffb1-0000-1000-8000-00805f9b34fb';
const $=id=>document.getElementById(id);
const form=$('form'), connect=$('connect'), disconnect=$('disconnect');
const inputs=['age','height','sex','mode','reference','confirm'].map($);
const decoder=new ScaleDecoder();
const expectedFlags=0xB3711623; // Model capability signature, not a device/user identifier.
let epoch=0, device=null, cleanup=[], wake=null, diagnostic={}, capabilities=null, ack=null, writing=false, attempted=false, readyToMeasure=false, result=null, receiptWriter=null;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const current=id=>id===epoch;
function update(){
  $('tech').value=JSON.stringify(diagnostic,null,2);
}
function setStatus(title,detail){$('status').textContent=title;$('detail').textContent=detail;}
function mark(step,state){$('s-'+step).className='step'+(state?' '+state:'');}
function showWeight(kg){$('weight').textContent=kg.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' kg';}
function unlock(){inputs.forEach(e=>e.disabled=false);connect.disabled=false;disconnect.disabled=true;$('confirm').checked=false;}
function dispose(){
  for(const f of cleanup.splice(0))f();
  const d=device;device=null;receiptWriter=null;
  if(d?.gatt?.connected)d.gatt.disconnect();
  if(wake){const w=wake;wake=null;void w.release().catch(()=>{});}
}
function end(title,detail){
  ++epoch; dispose(); diagnostic.disconnected=true; update(); unlock();
  if(!result)setStatus(title,detail);
  else setStatus('Leitura recebida',detail+' O resultado foi mantido na tela.');
}
async function stayAwake(id){
  if(!navigator.wakeLock || wake || !current(id) || document.visibilityState!=='visible')return;
  try{const w=await navigator.wakeLock.request('screen');if(!current(id)){await w.release();return;}wake=w;w.addEventListener('release',()=>{if(wake===w)wake=null;});}catch{}
}
function reset(){
  diagnostic={version:2,source:'Relaxmedic BLE',test_slot:8,device_verified:false,identification_receipt:null,frames_written:0,ack:null,measurement_receipt:null,rx:{},weight_kg:null,raw_count:0,complete:false};
  capabilities=null;ack=null;writing=false;attempted=false;readyToMeasure=false;result=null;
  decoder.reset();$('weight').textContent='— kg';$('raw').textContent='Valores brutos: —';$('copy').textContent='Copiar diagnóstico técnico';
  mark('connect','current');mark('sync','');mark('result','');update();
}
function onFrame(id,channel,bytes,sequence){
  if(!current(id))return;
  if(bytes.length===20 && bytes[2]===0 && (bytes.slice(3,19).reduce((sum,b)=>sum+b,0)&31)===(bytes[19]&31)){
    const cmd=bytes[3].toString(16).padStart(2,"0");
    // Record the opcode and count only, not arbitrary payload content.
    diagnostic.rx[cmd]=(diagnostic.rx[cmd]||0)+1;update();
  }
  const cap=decodeDeviceCapabilities(bytes);
  if(cap && !attempted){
    capabilities=cap;
    diagnostic.capabilities={supportsUserInfo:cap.supportsUserInfo,maxUsers:cap.maxUsers,protocolV2:cap.protocolV2,sequence:cap.sequence};
    diagnostic.device_verified=cap.flags===expectedFlags&&cap.supportsUserInfo&&cap.maxUsers===8&&cap.protocolV2;
    update();
  }
  if(attempted){
    const reply=decodeProfileAck(bytes,sequence);
    if(reply){ack=reply;diagnostic.ack={state:reply.state,accepted:reply.accepted};update();if(readyToMeasure&&reply.accepted)mark('sync','done');}
  }
  if(!readyToMeasure || writing || result)return;
  const reading=decoder.receive(channel,bytes);
  if(!reading)return;
  if(reading.kind==='weight'){
    if(reading.kg>1){showWeight(reading.kg);if(reading.stable){
      diagnostic.weight_kg=reading.kg;update();setStatus('Peso estabilizado','Aguarde o final da análise na balança.');
    }else setStatus('Pesagem em andamento','Aguarde a estabilização.');}
    return;
  }
  showWeight(reading.kg);diagnostic.weight_kg=reading.kg;
  diagnostic.raw_count=reading.validCount;diagnostic.raw_values=reading.raw.map(x=>Math.round(x*10));
  diagnostic.complete=reading.validCount===10;update();
  $('raw').textContent='Valores brutos: '+reading.validCount+' de 10';
  if(diagnostic.complete){
    result=reading;mark('result','current');
    setStatus('Confirmando medição','Mantenha a balança ligada. Aguarde a resposta técnica.');
    void confirmMeasurement(id,reading.sequence);
  }
}

async function confirmMeasurement(id,receivedSequence){
  if(!current(id)||!receiptWriter)return;
  diagnostic.measurement_receipt={received_sequence:receivedSequence,written:false};update();
  try{
    await receiptWriter.writeValueWithResponse(encodeReceipt(2,receivedSequence));
    if(!current(id))return;
    diagnostic.measurement_receipt.written=true;update();mark('result','done');
    setStatus('Dados recebidos!',ack?.accepted?'Perfil confirmado e recibo da leitura enviado. Confira o visor físico.':'Recibo da leitura enviado. Aceitação do perfil não confirmada. Confira o visor físico.');
  }catch{
    if(!current(id))return;
    diagnostic.measurement_receipt.error=true;update();mark('result','fail');
    setStatus('Dados recebidos; recibo pendente','A leitura foi recebida, mas não conseguimos confirmar seu pacote. Confira o visor físico.');
  }
}

async function waitFor(id,condition,limit){
  const start=Date.now();
  while(current(id)&&!condition()&&Date.now()-start<limit)await pause(50);
  return current(id)&&condition();
}
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(!form.reportValidity() || connect.disabled || !$('confirm').checked)return;
  if(!navigator.bluetooth){setStatus('Bluetooth indisponível','Abra a página no Google Chrome do tablet Android.');return;}
  const age=$('age').valueAsNumber,heightCm=$('height').valueAsNumber,sex=$('sex').value,mode=$('mode').value,weightKg=$('reference').valueAsNumber;
  const sequence=1; // Sequence 0 acknowledges A1; sequence 1 is the single B8 profile.
  let frames;
  try{frames=encodeActiveProfile({age,heightCm,sex,mode,slot:8,userId:0x45430008,nickname:'EC Teste',weightKg,targetKg:weightKg,
    sequence,timestamp:Math.floor(Date.now()/1000),offsetSeconds:-new Date().getTimezoneOffset()*60,
    features:{impedance:true,balance:false,heartRate:false,gravity:false,baby:false,smallItems:false}});
  }catch{setStatus('Revise o perfil','Confira idade, altura, sexo, modo e peso de referência.');return;}
  const id=++epoch;dispose();reset();inputs.forEach(el=>el.disabled=true);connect.disabled=true;disconnect.disabled=false;
  setStatus('Procurando Relaxmedic','Selecione a balança na janela Bluetooth.');
  try{
    const chosen=await navigator.bluetooth.requestDevice({filters:[{name:'Relaxmedic',services:[SERVICE]}],optionalServices:[SERVICE]});
    if(!current(id))return;
    device=chosen;
    const lost=()=>{if(current(id))end('Conexão encerrada',attempted?'O envio ou a medição pode ter sido interrompido. Não houve reenvio automático.':'Nenhum perfil foi enviado. Ligue a balança e tente novamente.');};
    chosen.addEventListener('gattserverdisconnected',lost);cleanup.push(()=>chosen.removeEventListener('gattserverdisconnected',lost));
    setStatus('Conectando','Aguarde a identificação da balança.');
    const server=await chosen.gatt.connect();
    if(!current(id)){if(chosen.gatt.connected&&device!==chosen)chosen.gatt.disconnect();return;}
    const service=await server.getPrimaryService(SERVICE);
    if(!current(id))return;
    const writer=await service.getCharacteristic(WRITE);
    if(!current(id))return;
    if(!writer.properties.write||typeof writer.writeValueWithResponse!=='function')throw Error('Canal de escrita com confirmação indisponível.');
    for(const channel of [LIVE,RESULT]){
      const char=await service.getCharacteristic(channel);
      if(!current(id))return;
      const handler=event=>{const v=event.target.value;onFrame(id,channel,new Uint8Array(v.buffer,v.byteOffset,v.byteLength),sequence);};
      char.addEventListener('characteristicvaluechanged',handler);cleanup.push(()=>char.removeEventListener('characteristicvaluechanged',handler));
      await char.startNotifications();if(!current(id))return;
    }
    mark('connect','done');mark('sync','current');void stayAwake(id);
    setStatus('Validando a identificação','Não suba ainda. Aguarde a confirmação.');
    const got=await waitFor(id,()=>capabilities!==null,6000);if(!current(id))return;
    if(!got||!diagnostic.device_verified){mark('sync','fail');end('Envio bloqueado','Modelo não confirmado nesta conexão. Nenhum comando de perfil foi enviado.');return;}
    // Follow the observed sequence: B0 acknowledgement of A1, B8 profile, B0 acknowledgement of A3.
    // The two B0 packets are transport receipts only; do not write any other commands.
    receiptWriter=writer;
    diagnostic.identification_receipt={received_sequence:capabilities.sequence,written:false};update();
    setStatus('Confirmando identificação','Aguarde o início da sincronização.');
    await writer.writeValueWithResponse(encodeReceipt(0,capabilities.sequence));
    if(!current(id))return;
    diagnostic.identification_receipt.written=true;update();
    attempted=true;writing=true;diagnostic.attempted=true;update();
    setStatus('Enviando perfil de teste','Enviando somente a posição 8. Não desligue a balança.');
    for(const frame of frames){
      if(!current(id))return;
      await writer.writeValueWithResponse(frame);
      if(!current(id))return;
      diagnostic.frames_written++;update();
    }
    writing=false;diagnostic.packet_sent=true;update();
    const responded=await waitFor(id,()=>ack!==null,2200);if(!current(id))return;
    if(responded&&!ack.accepted){
      mark('sync','fail');end('Perfil não aceito','A balança respondeu com erro. Não repetimos o comando. Envie o diagnóstico.');return;
    }
    readyToMeasure=true;decoder.reset();mark('sync',ack?.accepted?'done':'current');mark('result','current');
    setStatus(ack?.accepted?'Perfil confirmado!':'Perfil enviado, sem confirmação','Suba agora na balança e faça a medição normalmente.');
  }catch(err){
    if(!current(id))return;
    writing=false;
    diagnostic.error=err?.name==='NotFoundError'?'Seleção cancelada':attempted?'Erro durante o envio':diagnostic.identification_receipt?'Erro no recibo da identificação':'Erro de conexão ou canal indisponível';
    mark('sync','fail');end(attempted?'Envio interrompido':'Conexão não concluída',attempted?'O comando pode ter sido recebido parcialmente. Não será repetido automaticamente.':'Nenhum perfil foi enviado. Feche RelaxFit e nRF Connect, ligue a balança e tente novamente.');
  }
});
disconnect.addEventListener('click',()=>end('Desconectada','Nenhum novo comando será enviado.'));
$('copy').addEventListener('click',async()=>{
  update();try{await navigator.clipboard.writeText($('tech').value);$('copy').textContent='Diagnóstico copiado';}
  catch{$('diagnostic').open=true;$('tech').focus();$('tech').select();$('copy').textContent='Selecione e copie';}
});
$('full').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{}});
document.addEventListener('fullscreenchange',()=>$('full').textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia');
document.addEventListener('visibilitychange',()=>{if(device?.gatt?.connected)void stayAwake(epoch);});
window.addEventListener('pagehide',()=>{++epoch;dispose();});
window.addEventListener('pageshow',e=>{if(e.persisted)end('Desconectada','Reabra a conexão para outro teste.');});
reset();

}
