// Relaxmedic BLE read-only prototype. No student data, storage or device commands.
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

if (typeof document !== 'undefined') {
  const byId = id => document.getElementById(id);
  const connect = byId('connect'), disconnect = byId('disconnect');
  const status = byId('status'), weight = byId('weight'), detail = byId('detail');
  const image = byId('body-image'), raw = byId('raw'), result = byId('result');
  const decoder = new ScaleDecoder();
  let session = 0, device = null, completed = false, cleanup = [];
  const displayWeight = kg => kg.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const setStatus = (title, desc) => { status.textContent = title; detail.textContent = desc; };
  const active = on => { image.src = 'bodyscan-assets/reference-hologram-' + (on ? 'active' : 'idle') + '.png'; };
  function clearSession() {
    for (const fn of cleanup.splice(0)) fn();
    decoder.reset();
    const old = device; device = null;
    if (old?.gatt?.connected) old.gatt.disconnect();
  }
  function finishConnection(message) {
    session++;
    clearSession();
    connect.disabled = false; disconnect.disabled = true;
    active(false);
    if (completed) {
      setStatus('Teste registrado na tela', 'Balança desconectada. A última leitura foi mantida nesta tela.');
    } else {
      setStatus('Desconectada', message);
    }
  }
  disconnect.addEventListener('click', () => finishConnection('Toque em Conectar para repetir o teste.'));
  connect.addEventListener('click', async () => {
    if (!navigator.bluetooth) {
      setStatus('Bluetooth indisponível', 'Abra esta página diretamente no Google Chrome do tablet Android.');
      return;
    }
    const id = ++session;
    clearSession();
    completed = false; weight.textContent = '—'; raw.textContent = '—';
    result.hidden = true; active(false);
    connect.disabled = true; disconnect.disabled = false;
    setStatus('Procurando a balança', 'Ligue a balança e selecione Relaxmedic na lista do Bluetooth.');
    try {
      const chosen = await navigator.bluetooth.requestDevice({
        filters: [{namePrefix:'Relaxmedic'}, {services:[SERVICE]}],
        optionalServices: [SERVICE]
      });
      if (id !== session) return;
      device = chosen;
      const onLost = () => { if (id === session) finishConnection('A conexão terminou. Ligue a balança e tente novamente.'); };
      chosen.addEventListener('gattserverdisconnected', onLost);
      cleanup.push(() => chosen.removeEventListener('gattserverdisconnected', onLost));
      setStatus('Conectando…', 'Mantenha a balança ligada.');
      const server = await chosen.gatt.connect();
      if (id !== session) { if (chosen.gatt.connected) chosen.gatt.disconnect(); return; }
      const service = await server.getPrimaryService(SERVICE);
      if (id !== session) return;
      for (const uuid of [LIVE, RESULT]) {
        const characteristic = await service.getCharacteristic(uuid);
        if (id !== session) return;
        const listener = event => {
          if (id !== session) return;
          const v = event.target.value;
          const reading = decoder.receive(uuid, new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
          if (!reading || completed) return;
          weight.textContent = displayWeight(reading.kg);
          active(reading.kg > 0);
          if (reading.kind === 'weight') {
            setStatus(reading.stable ? 'Peso estabilizado' : 'Pesagem em andamento',
              reading.stable ? 'Aguarde os dados de bioimpedância.' : 'Aguarde a estabilização da balança.');
          } else {
            raw.textContent = reading.validCount + ' de 10';
            result.hidden = false;
            completed = reading.validCount === 10;
            setStatus(completed ? 'Dados recebidos!' : 'Leitura parcial',
              completed ? 'Peso e 10 valores brutos recebidos. Envie uma foto desta tela.' : 'Alguns valores brutos estão ausentes. Aguarde ou repita a medição.');
          }
        };
        characteristic.addEventListener('characteristicvaluechanged', listener);
        cleanup.push(() => characteristic.removeEventListener('characteristicvaluechanged', listener));
        await characteristic.startNotifications();
        if (id !== session) return;
      }
      if (!completed && weight.textContent === '—') setStatus('Conectada • pronta para medir', 'Agora faça a medição normalmente na balança.');
    } catch (err) {
      if (id !== session) return;
      finishConnection(err?.name === 'NotFoundError' ? 'Nenhuma balança selecionada. Ligue a balança e tente novamente.' : 'Não foi possível iniciar a leitura Bluetooth. Feche outros aplicativos da balança, ligue-a e tente novamente.');
    }
  });
  if (!navigator.bluetooth) setStatus('Abra no Google Chrome', 'Esta tela precisa do Bluetooth disponível no navegador Android.');
}
