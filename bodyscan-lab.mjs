// Relaxmedic BLE read-only prototype. Local-only profile; no storage or device commands.
export const SERVICE = '0000ffb0-0000-1000-8000-00805f9b34fb';
export const LIVE = '0000ffb2-0000-1000-8000-00805f9b34fb';
export const RESULT = '0000ffb3-0000-1000-8000-00805f9b34fb';

export function decodeFrame(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 20) return null;
  const checksum = bytes.slice(3, 19).reduce((sum, byte) => sum + byte, 0) & 31;
  if (checksum !== bytes[19]) return null;
  return { length: bytes[1], fragment: bytes[2], payload: bytes.slice(3, 19) };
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
      this.pending = { bytes: p, at: now };
      return null;
    }
    if (f.fragment !== 1 || !this.pending) return null;
    const payload = new Uint8Array(26);
    payload.set(this.pending.bytes);
    payload.set(p.slice(0, 10), 16);
    this.pending = null;
    const grams = gramsAt(payload, 2);
    if (!plausible(grams) || grams === 0) return null;
    const raw = Array.from({length: 10}, (_, i) => (payload[6 + i * 2] * 256 + payload[7 + i * 2]) / 10);
    return {kind:'result', kg: grams / 1000, raw, validCount: raw.filter(x => x > 0).length};
  }
}

export function validateProfile({age, heightCm, sex, mode}) {
  const a=Number(age), h=Number(heightCm);
  if(!Number.isInteger(a)||a<18||a>120||!Number.isFinite(h)||h<100||h>250||
    !['female','male'].includes(sex)||!['normal','athlete'].includes(mode)) return null;
  return {age:a,heightCm:h,sex,mode};
}
export function calculateBMI(kg, profile) {
  if(!profile || !Number.isFinite(kg) || kg<=1) return null;
  const valid=validateProfile(profile);
  return valid ? kg/(valid.heightCm/100)**2 : null;
}

// The UI retains completed and stabilized readings until an explicit new connection.
if (typeof document !== 'undefined') {
  const byId = id => document.getElementById(id);
  const connect = byId('connect'), disconnect = byId('disconnect');
  const status = byId('status'), weight = byId('weight'), detail = byId('detail');
  const raw = byId('raw'), result = byId('result'), technical = byId('technical');
  const decoder = new ScaleDecoder();
  let session = 0, device = null, completed = false, latestStable = null, latestResult = null, cleanup = [], wake = null;
  let selectedProfile=null, readingProfile=null;
  const profileInputs=['profile-age','profile-height','profile-sex','profile-mode'].map(byId);
  const profileState=byId('profile-state'), profileMessage=byId('profile-message');
  function setProfileLocked(locked) {
    [...profileInputs,byId('profile-save')].forEach(el=>el.disabled=locked);
  }
  function updateBMI() {
    const bmi=calculateBMI(latestStable,readingProfile);
    byId('bmi-row').hidden=bmi===null;
    byId('bmi-label').textContent=bmi===null?'IMC calculado pelo peso e altura':`IMC · altura da medição: ${readingProfile.heightCm.toLocaleString('pt-BR')} cm`;
    byId('bmi-value').textContent=bmi===null?'—':bmi.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
  }
  byId('profile-form').addEventListener('submit',event=>{
    event.preventDefault();
    if(connect.disabled)return;
    const [age,heightCm,sex,mode]=profileInputs.map(el=>el.value);
    const profile=validateProfile({age,heightCm,sex,mode});
    if(!profile){profileMessage.textContent='Confira idade, altura, sexo e modo.';return;}
    selectedProfile=profile;
    byId('profile-summary').textContent='Perfil da próxima avaliação confirmado';
    profileState.textContent='Perfil local confirmado · sincronização com a balança pendente.';
    profileMessage.textContent='Perfil confirmado para a próxima medição. Não enviado à balança.';
    byId('profile-panel').open=false;
  });
  for(const el of profileInputs)el.addEventListener('input',()=>{
    selectedProfile=null;
    byId('profile-summary').textContent='Perfil da avaliação · confirmar';
    profileState.textContent='Perfil ainda não confirmado.';
    profileMessage.textContent='Confirme o perfil antes da próxima medição.';
  });
  const displayWeight = kg => kg.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
  function phase(name, title, desc) {
    document.body.dataset.phase = name;
    status.textContent = title; detail.textContent = desc;
    const steps = ['connect', 'weight', 'result'];
    let current = ['idle','connecting','disconnected'].includes(name) ? 0 : ['ready','weighing'].includes(name) ? 1 : 2;
    for (let i=0;i<steps.length;i++) byId('step-'+steps[i]).className = 'step' + (name==='complete'||i<current?' done':i===current?' current':'');
  }
  async function keepScreen(id) {
    if (!navigator.wakeLock || wake || id !== session || !device?.gatt?.connected || document.visibilityState !== 'visible') return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (id !== session || !device?.gatt?.connected) { await lock.release(); return; }
      wake = lock;
      lock.addEventListener('release', () => { if (wake === lock) wake = null; }, {once:true});
    } catch { /* BLE measurement still works without screen wake lock. */ }
  }
  function clearSession() {
    for (const fn of cleanup.splice(0)) fn();
    decoder.reset();
    if (wake) { const old = wake; wake = null; void old.release().catch(()=>{}); }
    const old = device; device = null;
    if (old?.gatt?.connected) old.gatt.disconnect();
  }
  function finishConnection(message) {
    session++;
    clearSession();
    connect.disabled = false; disconnect.disabled = true; setProfileLocked(false);
    connect.textContent = latestStable !== null || latestResult ? 'Nova medição' : 'Conectar';
    if (completed) {
      phase('complete', 'Leitura recebida', 'Balança desconectada. A leitura permanece nesta tela.');
    } else if (latestResult || latestStable !== null) {
      phase('incomplete', 'Leitura incompleta', 'Conexão encerrada. O último peso estabilizado foi mantido; repita para receber todos os dados.');
      if (latestStable!==null) weight.textContent=displayWeight(latestStable);
    } else {
      phase('disconnected', 'Desconectada', message);
    }
  }
  function clearReading() {
    completed=false; latestStable=null; latestResult=null; decoder.reset();
    weight.textContent='—'; raw.textContent='—'; result.hidden=true; technical.value='';
    byId('weight-label').textContent='Peso da balança';
    readingProfile=selectedProfile?{...selectedProfile}:null; updateBMI();
  }
  function receive(reading) {
    if (!reading || completed) return;
    if (reading.kind === 'weight') {
      if (reading.stable && reading.kg>1) {
        latestStable=reading.kg; updateBMI();
        weight.textContent=displayWeight(reading.kg);
        byId('weight-label').textContent='Peso estabilizado';
        phase('stable', 'Peso estabilizado', 'Aguarde os dados de bioimpedância.');
      } else if (latestStable===null && !latestResult) {
        weight.textContent=displayWeight(reading.kg);
        phase(reading.kg>1?'weighing':'ready',reading.kg>1?'Pesagem em andamento':'Conectada • pronta para medir',
          reading.kg>1?'Aguarde a estabilização da balança.':'Suba na balança para iniciar a medição.');
      }
      return;
    }
    latestResult=reading; latestStable=reading.kg; updateBMI();
    weight.textContent=displayWeight(reading.kg);
    byId('weight-label').textContent='Peso estabilizado';
    raw.textContent=reading.validCount+' de 10'; result.hidden=false;
    completed=reading.validCount===10;
    technical.value=JSON.stringify({version:1,source:'Relaxmedic BLE',weight_kg:reading.kg,raw_values:reading.raw.map(x=>Math.round(x*10)),raw_count:reading.validCount,complete:completed},null,2);
    byId('result-note').textContent=completed?'Peso e dados brutos recebidos. Composição corporal em validação.':'Alguns valores estão ausentes. Aguarde ou repita a medição.';
    phase(completed?'complete':'stable',completed?'Dados recebidos!':'Leitura parcial',completed?'Medição Bluetooth concluída.':'Aguardando dados completos de bioimpedância.');
  }
  disconnect.addEventListener('click', () => finishConnection('Toque em Conectar para repetir o teste.'));
  byId('fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else byId('fullscreen').textContent='Indisponível';
    } catch { byId('fullscreen').textContent='Indisponível'; }
  });
  document.addEventListener('fullscreenchange',()=>{byId('fullscreen').textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void keepScreen(session);});
  window.addEventListener('pagehide',()=>{session++;clearSession();});
  window.addEventListener('pageshow',event=>{if(event.persisted)finishConnection('Ligue a balança e toque em Conectar novamente.');});
  byId('copy').addEventListener('click',async()=>{
    if(!latestResult)return;
    try{await navigator.clipboard.writeText(technical.value);byId('copy').textContent='Dados copiados';}
    catch{byId('diagnostic').open=true;technical.focus();technical.select();byId('copy').textContent='Selecione e copie os dados';}
  });
  connect.addEventListener('click', async () => {
    if (!navigator.bluetooth) {
      phase('disconnected','Bluetooth indisponível','Abra esta página diretamente no Google Chrome do tablet.');
      return;
    }
    const id = ++session;
    clearSession();
    connect.disabled = true; disconnect.disabled = false; setProfileLocked(true);
    byId('profile-panel').open=false;
    phase('connecting','Procurando a balança','Ligue a balança e selecione Relaxmedic na lista do Bluetooth.');
    try {
      const chosen = await navigator.bluetooth.requestDevice({
        filters: [{namePrefix:'Relaxmedic'}, {services:[SERVICE]}],
        optionalServices: [SERVICE]
      });
      if (id !== session) return;
      clearReading();
      byId('copy').textContent='Copiar dados técnicos';
      byId('diagnostic').open=false;
      device = chosen;
      const onLost = () => { if (id === session) finishConnection('A conexão terminou. Ligue a balança e tente novamente.'); };
      chosen.addEventListener('gattserverdisconnected', onLost);
      cleanup.push(() => chosen.removeEventListener('gattserverdisconnected', onLost));
      phase('connecting','Conectando…','Mantenha a balança ligada.');
      const server = await chosen.gatt.connect();
      if (id !== session) { if (chosen.gatt.connected && device !== chosen) chosen.gatt.disconnect(); return; }
      const service = await server.getPrimaryService(SERVICE);
      if (id !== session) return;
      // Keep the field-tested subscription order: live weight, then result.
      for (const uuid of [LIVE, RESULT]) {
        const characteristic = await service.getCharacteristic(uuid);
        if (id !== session) return;
        const listener = event => {
          if (id !== session) return;
          const v = event.target.value;
          receive(decoder.receive(uuid,new Uint8Array(v.buffer,v.byteOffset,v.byteLength)));
        };
        characteristic.addEventListener('characteristicvaluechanged', listener);
        cleanup.push(() => characteristic.removeEventListener('characteristicvaluechanged', listener));
        await characteristic.startNotifications();
        if (id !== session) return;
      }
      if (!completed && latestStable===null && weight.textContent==='—') phase('ready','Conectada • pronta para medir','Agora faça a medição normalmente na balança.');
      void keepScreen(id);
    } catch (err) {
      if (id !== session) return;
      finishConnection(err?.name === 'NotFoundError' ? 'Nenhuma balança selecionada. Ligue a balança e tente novamente.' : 'Não foi possível iniciar a leitura Bluetooth. Feche os outros aplicativos da balança, ligue-a e tente novamente.');
    }
  });
  if (!navigator.bluetooth) phase('disconnected','Abra no Google Chrome','Esta tela precisa do Bluetooth disponível no navegador Android.');
}
