// Experimental, independently implemented frame encoder. No hardware I/O.
// Inputs must be explicitly chosen; never infer an occupied profile slot.
// This active-profile variant has a 32-bit ID and no slot or user-list field.
// A successful GATT write does not guarantee that the device accepted the profile.
export function encodeActiveProfile({
  age, heightCm, sex, mode, userId, weightKg, sequence, timestamp, offsetSeconds, features
}) {
  const requireInt = (value, min, max, name) => {
    if (!Number.isInteger(value) || value < min || value > max) throw Error(name);
  };
  requireInt(age, 18, 120, 'idade');
  requireInt(heightCm, 100, 250, 'altura');
  requireInt(userId, 1, 0xffffffff, 'ID de perfil');
  requireInt(sequence, 0, 255, 'sequência');
  requireInt(timestamp, 0, 0xffffffff, 'horário');
  requireInt(offsetSeconds, -50400, 50400, 'fuso');
  if (!['male','female'].includes(sex) || !['normal','athlete'].includes(mode)) throw Error('perfil');
  if (!Number.isFinite(weightKg) || weightKg < 1 || weightKg > 300) throw Error('peso');
  const keys=['impedance','balance','heartRate','gravity','baby','smallItems'];
  if (!features || Object.keys(features).some(k=>!keys.includes(k)) || keys.some(k=>typeof features[k]!=='boolean')) throw Error('funções');
  const timezone=Math.floor(Math.abs(offsetSeconds)/60)|(offsetSeconds<0?0x8000:0);
  const frame=new Uint8Array(20);
  const body=frame.subarray(3,19);
  const view=new DataView(body.buffer,body.byteOffset,body.byteLength);
  frame.set([sequence,16,0]);
  body[0]=0xBA;
  view.setUint32(1,timestamp,false);
  view.setUint16(5,timezone,false);
  view.setUint32(7,userId,false);
  body[11]=heightCm;
  view.setUint16(12,Math.floor(weightKg*100+1e-8)|(mode==='athlete'?0x8000:0),false);
  body[14]=age|(sex==='male'?0x80:0);
  body[15]=keys.reduce((bits,key,index)=>bits|(features[key]?1<<index:0),0);
  frame[19]=body.reduce((sum,b)=>sum+b,0)&31; // kg unit
  return [frame];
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
    const grams = ((payload[2]&3)*65536 + payload[3]*256 + payload[4]);
    if (!plausible(grams) || grams === 0) return null;
    const raw = Array.from({length: 10}, (_, i) => (payload[6 + i * 2] * 256 + payload[7 + i * 2]) / 10);
    return {kind:'result', sequence:f.sequence, algorithmWire:payload[1], kg: grams / 1000, raw, validCount: raw.filter(x => x > 0).length};
  }
}

// BodyScan result model: only real BLE weight, arithmetic and explicitly entered
// values from the same physical/RelaxFit reading. No proprietary BIA estimation.
export const MANUAL_FIELDS={
  fat_percent:100,water_percent:100,muscle_kg:300,bone_kg:300,
  skeletal_muscle_percent:100,visceral_fat_index:100,bmr_kcal:10000,body_age:150,
  right_arm_kg:300,left_arm_kg:300,trunk_kg:300,right_leg_kg:300,left_leg_kg:300
};
export function buildReport(weightKg,heightCm,manual={}){
  if(!Number.isFinite(weightKg)||weightKg<=0||weightKg>300||!Number.isFinite(heightCm)||heightCm<100||heightCm>250)throw Error('Peso ou altura inválidos');
  const metrics={
    weight:{value:weightKg,source:'Bluetooth'},
    bmi:{value:weightKg/(heightCm/100)**2,source:'Calculado: peso e altura do perfil'}
  };
  for(const [key,value] of Object.entries(manual)){
    if(!Object.hasOwn(MANUAL_FIELDS,key)||typeof value!=='number'||!Number.isFinite(value)||value<0||value>MANUAL_FIELDS[key]||(key.endsWith('_kg')&&value>weightKg))throw Error('Confira os valores informados e suas unidades.');
    metrics[key]={value,source:'Informado do visor / RelaxFit'};
  }
  if(Object.hasOwn(manual,'fat_percent')){
    metrics.lean_percent={value:100-manual.fat_percent,source:'Calculado do % informado'};
    metrics.fat_mass={value:weightKg*manual.fat_percent/100,source:'Calculado do % informado'};
  }
  return metrics;
}

if (typeof document !== "undefined") {
const WRITE='0000ffb1-0000-1000-8000-00805f9b34fb';
const $=id=>document.getElementById(id);
const form=$('form'), connect=$('connect'), disconnect=$('disconnect');
const inputs=['age','height','sex','mode','reference','confirm'].map($);
const decoder=new ScaleDecoder();
const expectedFlags=0xB3711623; // Model capability signature, not a device/user identifier.
let localProfile=null, integration=null, engineFinished=false;
function integrationReady(){
 const b=$('return-integration');
 b.disabled=!(integration&&result&&diagnostic.device_verified&&diagnostic.complete&&diagnostic.ack?.accepted&&diagnostic.measurement_receipt?.written&&engineFinished&&!diagnostic.local_engine?.error&&diagnostic.local_engine?.metric_count>0&&!Object.keys(manualValues).length);
}
function bindIntegratedProfile(){
 if(!integration)return;
 const p=integration.profile;
 for(const [id,val] of Object.entries({age:p.age,height:p.height,sex:p.sex,mode:p.mode,reference:integration.reference}))$(id).value=val;
 $('age').readOnly=true;$('height').readOnly=true;$('reference').readOnly=true;$('sex').disabled=true;$('mode').disabled=true;
 $('profile-title').textContent='Avaliação vinculada';
 $('integration-info').hidden=false;$('integration-info').textContent='Aluno selecionado: '+integration.name+' · Confira o perfil e confirme a leitura.';
 $('integration-actions').hidden=false;$('report-name').value=integration.name;
}
void (async()=>{try{const p=await window.BSNative?.integrationContext();if(p?.active){integration=p;bindIntegratedProfile();integrationReady()}}catch{}})();
$('return-integration').addEventListener('click',async()=>{
 integrationReady();const button=$('return-integration');if(button.disabled)return;
 button.disabled=true;
 try{await window.BSNative.returnIntegration({...JSON.parse(reportText()),profile:localProfile,complete:diagnostic.complete,device_verified:diagnostic.device_verified,ack:diagnostic.ack.accepted,receipt:diagnostic.measurement_receipt.written,engine:engineFinished});$('save-status').textContent='Retorno enviado ao Chrome. Confira a confirmação de gravação na Evolução Corporal.'}
 catch{$('save-status').textContent='Não foi possível retornar ao painel. Abra o Chrome e tente novamente.'}
 finally{integrationReady()}
});
let profileHeight=null, manualValues={}, reportMetrics={}, measuredAt=null;
let epoch=0, device=null, cleanup=[], wake=null, diagnostic={}, capabilities=null, ack=null, writing=false, attempted=false, readyToMeasure=false, result=null, receiptWriter=null;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const current=id=>id===epoch;
function update(){
  $('tech').value=JSON.stringify(diagnostic,null,2);
}
function setPresentation(phase){$('main').className=phase;}
function setStatus(title,detail){$('status').textContent=title;$('detail').textContent=detail;$('scan-state').textContent=title;$('scan-instruction').textContent=detail;}
const gaugeMax={weight:300,fat_percent:100,lean_percent:100,skeletal_muscle_percent:100,water_percent:100,muscle_kg:300};
const compactFields=['bmi','fat_mass','bone_kg','visceral_fat_index','bmr_kcal','body_age','subcutaneous_fat_percent','protein_percent'];
const segmentFields=['right_arm_kg','left_arm_kg','trunk_kg','right_leg_kg','left_leg_kg','right_arm_fat_kg','left_arm_fat_kg','trunk_fat_kg','right_leg_fat_kg','left_leg_fat_kg'];
const fmt=(n,k)=>{const kg=k==='weight'||k.endsWith('_kg')||k==='fat_mass';const pct=k.endsWith('_percent')||k==='bmi';return n.toLocaleString('pt-BR',{minimumFractionDigits:kg?2:pct?1:0,maximumFractionDigits:kg?2:pct?1:0});};
function renderReport(){
  for(const key of [...Object.keys(gaugeMax),...compactFields]){
    const m=reportMetrics[key];
    $('value-'+key).textContent=m?fmt(m.value,key):'—';
    $('metric-'+key).className='biomarker'+(compactFields.includes(key)?' compact':'')+(m?'':' pending');
    $('source-'+key).textContent=m?m.source:'Aguardando dados';
    if(key in gaugeMax){
      const deg=m?Math.min(gaugeMax[key],Math.max(0,m.value))/gaugeMax[key]*180:0;
      const a=(deg+180)*Math.PI/180;
      const pointer=$('pointer-'+key);
      pointer.style.setProperty('--marker-x',(50+50*Math.cos(a))+'%');
      pointer.style.setProperty('--marker-y',((50+50*Math.sin(a))*1.96)+'%');
      $('metric-'+key).style.setProperty('--progress',deg+'deg');
    }
  }
  for(const key of segmentFields)$('value-'+key).textContent=reportMetrics[key]?fmt(reportMetrics[key].value,key)+' kg':'—';
  const filled=segmentFields.filter(key=>reportMetrics[key]).length;
  $('segment-source').textContent=filled?filled+' de 10 valores segmentares disponíveis · estimativas locais em validação.':'Valores segmentares pendentes.';
  $('result-meta').textContent=measuredAt?'Leitura real · '+new Date(measuredAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'Leitura real · origem informada em cada marcador';
  for(let i=0;i<10;i++)$('raw-'+i).textContent=result?String(Math.round(result.raw[i]*10)):'—';
  if(result&&$('report-dialog').open)renderStudentReport();
}
function reportText(){
  if(!result)return '';
  return JSON.stringify({source:'BodyScan 360',measured_at:measuredAt,algorithm_wire:result.algorithmWire,validation:'experimental; comparar com RelaxFit',metrics:reportMetrics,raw_count:result.validCount,raw_values:result.raw.map(x=>Math.round(x*10))},null,2);
}
const reportFields=[["weight","Peso corporal","kg"],["fat_percent","Gordura corporal","%"],["muscle_kg","Massa muscular","kg"],["lean_percent","Massa magra","%"],["skeletal_muscle_percent","Músculo esquelético","%"],["water_percent","Água corporal","%"],["bmi","IMC","kg/m²"],["fat_mass","Massa de gordura","kg"],["bone_kg","Massa óssea","kg"],["visceral_fat_index","Gordura visceral","índice"],["subcutaneous_fat_percent","Gordura subcutânea","%"],["protein_percent","Proteína","%"],["bmr_kcal","Metabolismo basal","kcal/dia"],["body_age","Idade corporal","anos"]];
const reportSegments=[["Braço direito","right_arm_kg","right_arm_fat_kg"],["Braço esquerdo","left_arm_kg","left_arm_fat_kg"],["Tronco","trunk_kg","trunk_fat_kg"],["Perna direita","right_leg_kg","right_leg_fat_kg"],["Perna esquerda","left_leg_kg","left_leg_fat_kg"]];
let reportLayout='standard';
const shortSource=m=>!m?'—':m.source==='Bluetooth'?'Bluetooth':m.source.startsWith('Calculado')?'Cálculo':m.source.startsWith('Informado')?'Informado':'Estimativa';
function pdfPayload(){
 const selected={};
 for(const key of [...reportFields.map(f=>f[0]),...segmentFields]){const m=reportMetrics[key];if(m&&Number.isFinite(m.value))selected[key]={value:m.value,source:shortSource(m)};}
 return {layout:reportLayout,name:$('report-name').value.trim().slice(0,60),date:new Date(measuredAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}),profile:localProfile,metrics:selected};
}
function paperNode(tag,cls,value){const node=document.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=value;return node;}
function renderStudentReport(){
 if(!result)return;
 const data=pdfPayload(),sheet=$('report-sheet');
 sheet.replaceChildren();sheet.className='report-sheet'+(reportLayout==='simple'?' paper-simple':'');
 const header=paperNode('div','paper-header');
 header.append(paperNode('div','paper-brand','EVOLUÇÃO CORPORAL | BODYSCAN 360'),paperNode('div','paper-title',reportLayout==='standard'?'Relatório de composição corporal':'Resumo da avaliação'));
 const profile=data.profile||{};
 header.append(paperNode('div','paper-sub',(data.name?data.name+' · ':'')+data.date),
 paperNode('div','paper-sub',profile.age+' anos · '+profile.height+' cm · '+(profile.sex==='female'?'Feminino':'Masculino')+' · '+(profile.mode==='athlete'?'Atleta':'Normal')));
 sheet.append(header);
 const body=paperNode('div','paper-content'),grid=paperNode('div','paper-grid');
 body.append(paperNode('div','paper-section','Composição corporal'));
 for(const [key,label,unit] of reportFields){const m=data.metrics[key],card=paperNode('div','paper-metric');
 card.append(paperNode('span','',label),paperNode('strong','',m?fmt(m.value,key)+' '+unit:'—'),paperNode('small','',m?m.source:'Não disponível'));grid.append(card);}
 body.append(grid,paperNode('div','paper-section','Análise segmentar (kg)'));
 const table=paperNode('table','paper-table'),head=paperNode('tr','');for(const label of ['Região','Músculo','Gordura'])head.append(paperNode('th','',label));table.append(head);
 for(const [label,muscle,fat] of reportSegments){const row=paperNode('tr','');row.append(paperNode('td','',label));for(const key of [muscle,fat]){const m=data.metrics[key];row.append(paperNode('td','',m?fmt(m.value,key)+' · '+m.source:'—'));}table.append(row);}
 body.append(table,paperNode('p','paper-note','Estimativas locais de composição em validação. Não é diagnóstico nem define metas de saúde. Campos ausentes permanecem vazios. Compartilhe somente com autorização da pessoa avaliada.'));
 sheet.append(body);
 $('report-preview').value=reportText();
}
function selectReportLayout(layout){reportLayout=layout;$('report-standard').setAttribute('aria-selected',String(layout==='standard'));$('report-simple').setAttribute('aria-selected',String(layout==='simple'));$('report-sheet').setAttribute('aria-labelledby',layout==='standard'?'report-standard':'report-simple');renderStudentReport();}
function openStudentReport(){if(!result)return;$('report-share-status').textContent='';selectReportLayout('standard');$('report-dialog').showModal();}

function mark(step,state){$('s-'+step).className='step'+(state?' '+state:'');}
function showWeight(kg){$('weight').textContent=kg.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' kg';}
function unlock(){inputs.forEach(e=>e.disabled=false);bindIntegratedProfile();connect.disabled=false;disconnect.disabled=true;$('scan-stop').disabled=true;$('confirm').checked=false;}
function dispose(){
  for(const f of cleanup.splice(0))f();
  const d=device;device=null;receiptWriter=null;
  if(d?.gatt?.connected)d.gatt.disconnect();
  if(wake){const w=wake;wake=null;void w.release().catch(()=>{});}
}
function end(title,detail){
  ++epoch; dispose(); diagnostic.disconnected=true; update(); unlock();
  if(!result){setPresentation('');setStatus(title,detail);}
  else if(diagnostic.complete && diagnostic.measurement_receipt?.written){mark('result','done');setStatus('Leitura concluída','Dados completos e recibo confirmado. Balança desconectada; o resultado foi mantido na tela.');}
  else setStatus('Leitura recebida; recibo pendente','Dados recebidos. A confirmação do pacote não foi concluída; o resultado foi mantido na tela.');
}
async function stayAwake(id){
  if(!navigator.wakeLock || wake || !current(id) || document.visibilityState!=='visible')return;
  try{const w=await navigator.wakeLock.request('screen');if(!current(id)){await w.release();return;}wake=w;w.addEventListener('release',()=>{if(wake===w)wake=null;});}catch{}
}
function reset(){
  diagnostic={version:5,source:'Relaxmedic BLE',profile_command:'BA',profile_scope:'active_profile_no_slot',device_verified:false,identification_receipt:null,frames_written:0,ack:null,measurement_receipt:null,rx:{},rx_lengths:{},weight_kg:null,raw_count:0,complete:false};
  document.querySelector('.result-note').textContent='Peso e IMC automáticos; composição local em validação. Os indicadores pendentes não recebem valores inventados.';
  capabilities=null;ack=null;writing=false;attempted=false;readyToMeasure=false;result=null;
  profileHeight=null;manualValues={};reportMetrics={};measuredAt=null;engineFinished=false;integrationReady();
  for(const key of Object.keys(MANUAL_FIELDS))$('manual-'+key).value='';
  $('manual-status').textContent='';$('save-status').textContent='';$('manual-details').open=false;renderReport();
  $('report-name').value=integration?.name||'';$('report-share-status').textContent='';
  if($('report-dialog').open)$('report-dialog').close();
  setPresentation('');$('scan-stop').textContent='Interromper / desconectar';
  decoder.reset();$('weight').textContent='— kg';$('raw').textContent='Valores brutos: —';$('copy').textContent='Copiar diagnóstico técnico';
  mark('connect','current');mark('sync','');mark('result','');update();
}
function beginMeasurement(){
  if(readyToMeasure || result)return;
  readyToMeasure=true;decoder.reset();mark('sync','done');mark('result','current');
  setPresentation('scan-ready');
  setStatus('Perfil confirmado!','Suba agora na balança e faça a medição normalmente.');
}
function onFrame(id,channel,bytes,sequence){
  if(!current(id))return;
  if(bytes.length===20 && bytes[2]===0 && (bytes.slice(3,19).reduce((sum,b)=>sum+b,0)&31)===(bytes[19]&31)){
    const cmd=bytes[3].toString(16).padStart(2,"0");
    // Record the opcode and count only, not arbitrary payload content.
    diagnostic.rx[cmd]=(diagnostic.rx[cmd]||0)+1;const shape=cmd+':'+bytes[1];diagnostic.rx_lengths[shape]=(diagnostic.rx_lengths[shape]||0)+1;update();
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
    if(reply){ack=reply;diagnostic.ack={state:reply.state,accepted:reply.accepted};update();if(!writing&&!readyToMeasure){if(reply.accepted)beginMeasurement();else{mark('sync','fail');end('Perfil não aceito','A balança respondeu com erro. Nenhum comando será repetido. Copie o diagnóstico.');}}}
  }
  if(!readyToMeasure || writing || result)return;
  const reading=decoder.receive(channel,bytes);
  if(!reading)return;
  if(reading.kind==='weight'){
    if(reading.kg>1){setPresentation('scan-active');showWeight(reading.kg);if(reading.stable){
      diagnostic.weight_kg=reading.kg;update();setStatus('Peso estabilizado','Aguarde o final da análise na balança.');
    }else setStatus('Pesagem em andamento','Aguarde a estabilização.');}
    return;
  }
  showWeight(reading.kg);diagnostic.weight_kg=reading.kg;
  diagnostic.raw_count=reading.validCount;diagnostic.raw_values=reading.raw.map(x=>Math.round(x*10));
  diagnostic.algorithm_wire=reading.algorithmWire;diagnostic.complete=reading.validCount===10;update();
  $('raw').textContent='Valores brutos: '+reading.validCount+' de 10';
  if(diagnostic.complete){
    result=reading;mark('result','current');
    measuredAt=new Date().toISOString();
    reportMetrics=buildReport(reading.kg,profileHeight,manualValues);renderReport();
    $('scan-stop').textContent='Desconectar';setPresentation('result-view');
    window.scrollTo?.(0,0);
    setStatus('Confirmando medição','Mantenha a balança ligada. Aguarde a resposta técnica.');
    void confirmMeasurement(id,reading.sequence);
    void calculateLocal(reading,localProfile);
  }
}

async function calculateLocal(reading,profile){
  if(!window.BSNative || !profile)return;
  const note=document.querySelector('.result-note');
  note.textContent='Processando composição pelo motor local. Não é avaliação validada.';
  try{
    const out=await window.BSNative.calculate({...profile,weight:reading.kg,wire:reading.algorithmWire,raw:reading.raw});
    if(result!==reading)return;
    diagnostic.local_engine={algorithm:out.algorithm,standard:out.standard,metric_count:Object.keys(out.metrics||{}).length,segment_count:segmentFields.filter(key=>Number.isFinite(out.metrics?.[key])&&out.metrics[key]>0).length,validated:false};
    for(const [key,value] of Object.entries(out.metrics||{})){
      if(Number.isFinite(value)&&value>0)reportMetrics[key]={value,source:'Motor local RelaxFit · em validação'};
    }
    renderReport();update();engineFinished=true;integrationReady();
    note.textContent='Composição calculada localmente pelo motor RelaxFit, ainda em validação. Compare com o aplicativo oficial antes de utilizar em avaliações. Campos não confirmados permanecem vazios.';
  }catch(err){if(result!==reading)return;diagnostic.local_engine={error:String(err.message||err),algorithm_wire:reading.algorithmWire,validated:false};update();note.textContent='Peso e IMC recebidos. Motor local: '+String(err.message||err)+'. Os demais marcadores permanecem pendentes.';}
}
async function confirmMeasurement(id,receivedSequence){
  if(!current(id)||!receiptWriter)return;
  diagnostic.measurement_receipt={received_sequence:receivedSequence,written:false};update();
  try{
    await receiptWriter.writeValueWithResponse(encodeReceipt(2,receivedSequence));
    if(!current(id))return;
    diagnostic.measurement_receipt.written=true;update();mark('result','done');integrationReady();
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
  const sequence=1; // Sequence 0 acknowledges A1; sequence 1 is the single BA active profile.
  let frames;
  try{frames=encodeActiveProfile({age,heightCm,sex,mode,userId:0x45430008,weightKg,
    sequence,timestamp:Math.floor(Date.now()/1000),offsetSeconds:-new Date().getTimezoneOffset()*60,
    features:{impedance:true,balance:false,heartRate:false,gravity:false,baby:false,smallItems:false}});
  }catch{setStatus('Revise o perfil','Confira idade, altura, sexo, modo e peso de referência.');return;}
  const id=++epoch;dispose();reset();profileHeight=heightCm;localProfile={age,height:heightCm,sex,mode};inputs.forEach(el=>el.disabled=true);connect.disabled=true;disconnect.disabled=false;$('scan-stop').disabled=false;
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
    // Follow the observed sequence: B0 acknowledgement of A1, BA active profile, B0 acknowledgement of A3.
    // The two B0 packets are transport receipts only; do not write any other commands.
    receiptWriter=writer;
    diagnostic.identification_receipt={received_sequence:capabilities.sequence,written:false};update();
    setStatus('Confirmando identificação','Aguarde o início da sincronização.');
    await writer.writeValueWithResponse(encodeReceipt(0,capabilities.sequence));
    if(!current(id))return;
    diagnostic.identification_receipt.written=true;update();
    attempted=true;writing=true;diagnostic.attempted=true;update();
    setStatus('Enviando perfil de teste','Enviando um único perfil ativo de teste, sem lista de usuários. Não desligue a balança.');
    for(const frame of frames){
      if(!current(id))return;
      await writer.writeValueWithResponse(frame);
      if(!current(id))return;
      diagnostic.frames_written++;update();
    }
    writing=false;diagnostic.packet_sent=true;update();
    const responded=await waitFor(id,()=>ack!==null,3000);if(!current(id))return;
    if(responded&&!ack.accepted){
      mark('sync','fail');end('Perfil não aceito','A balança respondeu com erro. Não repetimos o comando. Envie o diagnóstico.');return;
    }
    if(ack?.accepted)beginMeasurement();
    else {mark('sync','fail');setStatus('Perfil enviado, sem confirmação','Não precisa subir. Copie o diagnóstico técnico. Se a confirmação chegar, avisaremos na tela.');}
  }catch(err){
    if(!current(id))return;
    writing=false;
    diagnostic.error=err?.name==='NotFoundError'?'Seleção cancelada':attempted?'Erro durante o envio':diagnostic.identification_receipt?'Erro no recibo da identificação':'Erro de conexão ou canal indisponível';
    mark('sync','fail');end(attempted?'Envio interrompido':'Conexão não concluída',attempted?'O comando pode ter sido recebido parcialmente. Não será repetido automaticamente.':'Nenhum perfil foi enviado. Feche RelaxFit e nRF Connect, ligue a balança e tente novamente.');
  }
});
disconnect.addEventListener('click',()=>end('Desconectada','Nenhum novo comando será enviado.'));
$('scan-stop').addEventListener('click',()=>end('Desconectada',result?'Balança desconectada.':'Leitura interrompida. Nenhum novo comando será enviado.'));
$('new-reading').addEventListener('click',()=>{
  end('Desconectada','Nenhum novo comando será enviado.');reset();
  setStatus('Pronto para conectar','Confirme o perfil, ligue a balança e toque em Conectar e sincronizar.');
  window.scrollTo?.(0,0);
});
$('manual-form').addEventListener('submit',e=>{
  e.preventDefault();
  if(!result||!$('manual-form').reportValidity())return;
  const entered={};
  for(const key of Object.keys(MANUAL_FIELDS)){
    const input=$('manual-'+key);
    if(input.value.trim()!=='')entered[key]=input.valueAsNumber;
  }
  try{
    const next=buildReport(result.kg,profileHeight,entered);
    manualValues=entered;reportMetrics=next;renderReport();integrationReady();
    $('manual-status').textContent='Marcadores atualizados com os valores informados.';
    $('save-status').textContent='';
    $('manual-details').open=false;
  }catch(err){$('manual-status').textContent=err.message;}
});
$('copy-result').addEventListener('click',async()=>{
  if(!result)return;
  try{await window.BSNative.copy(reportText());$('save-status').textContent='Resultado copiado.'}
  catch{$('save-status').textContent='Não foi possível copiar. Abra Ver relatório e selecione o texto.'}
});
$('download-result').addEventListener('click',openStudentReport);
$('open-reports').addEventListener('click',openStudentReport);
$('report-standard').addEventListener('click',()=>selectReportLayout('standard'));
$('report-simple').addEventListener('click',()=>selectReportLayout('simple'));
$('report-name').addEventListener('input',renderStudentReport);
$('share-report').addEventListener('click',async()=>{
 if(!result||!window.BSNative?.sharePdf)return;
 const button=$('share-report');button.disabled=true;
 try{await window.BSNative.sharePdf(pdfPayload());$('report-share-status').textContent='PDF pronto. Escolha o destinatário no menu do Android.';}
 catch{$('report-share-status').textContent='Não foi possível abrir o compartilhamento. Tente novamente.';}
 finally{button.disabled=false;}
});
$('close-report').addEventListener('click',()=>$('report-dialog').close());
$('copy-report').addEventListener('click',async()=>{
  if(!result)return;
  $('report-preview').value=reportText();
  try{await window.BSNative.copy(reportText());$('copy-report').textContent='Copiado';}
  catch{$('report-preview').focus();$('report-preview').select();}
});
$('copy').addEventListener('click',async()=>{
  update();try{await window.BSNative.copy($('tech').value);$('copy').textContent='Diagnóstico copiado';}
  catch{$('diagnostic').open=true;$('tech').focus();$('tech').select();$('copy').textContent='Selecione e copie';}
});
$('full').addEventListener('click',async()=>{
  try{
    if(window.BSNative?.fullscreen){const state=await window.BSNative.fullscreen();$('full').textContent=state.active?'Sair da tela cheia':'Tela cheia';}
    else if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();
  }catch{}
});
document.addEventListener('fullscreenchange',()=>{if(!window.BSNative?.fullscreen)$('full').textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';});
document.addEventListener('visibilitychange',()=>{if(device?.gatt?.connected)void stayAwake(epoch);});
window.addEventListener('pagehide',()=>{++epoch;dispose();});
window.addEventListener('pageshow',e=>{if(e.persisted)end('Desconectada','Reabra a conexão para outro teste.');});
reset();

}

