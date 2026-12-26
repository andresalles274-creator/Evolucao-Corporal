// Local diagnostic: never sends a file or Bluetooth command.
const MAX=32*1024*1024;
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('-').toUpperCase();
const isSnoop=b=>b.length>=16&&String.fromCharCode(...b.slice(0,8))==='btsnoop\0';
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const u16=(b,i)=>b[i]|(b[i+1]<<8);
export function macBytes(mac) {
  if(!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac))throw Error('Informe o endereço Bluetooth no formato XX:XX:XX:XX:XX:XX.');
  return mac.split(':').reverse().map(x=>parseInt(x,16));
}
async function inflate(bytes,format,max=MAX){
  const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader();
  let size=0;const chunks=[];
  try{
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('Arquivo interno grande demais.');chunks.push(value);}
  }finally{await reader.cancel().catch(()=>{});}
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
// Android's compact embedded BTSnooz format: documented by AOSP btsnooz.py.
// Decode only the marked Bluetooth section; never retain/export the surrounding text.
const BEGIN='--- BEGIN:BTSNOOP_LOG_SUMMARY', END='--- END:BTSNOOP_LOG_SUMMARY';
export async function findSnooz(stream) {
  const reader=stream.pipeThrough(new TextDecoderStream()).getReader();
  let carry='',collect=false,size=0,scanned=0;const parts=[];
  try {
    for(;;){
      const {value='',done}=await reader.read();scanned+=value.length;
      if(scanned>256*1024*1024)throw Error('Texto de diagnóstico acima do limite de leitura local.');
      const lines=(carry+value).split(/\r?\n/);carry=done?'':lines.pop();
      if(carry.length>4*1024*1024){if(collect)throw Error('Resumo Bluetooth inválido.');carry=carry.slice(-256);}
      for(const line of lines){
        if(!collect){if(line.includes(BEGIN))collect=true;continue;}
        if(line.includes(END))return parts.join('');
        const fragment=line.trim();
        if(!/^[A-Za-z0-9+/=]*$/.test(fragment))throw Error('Resumo Bluetooth inválido.');
        size+=fragment.length;if(size>MAX)throw Error('Resumo Bluetooth acima do limite.');
        parts.push(fragment);
      }
      if(done)return null;
    }
  }finally{await reader.cancel().catch(()=>{});}
}
export async function decodeSnooz(encoded){
  const snooz=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  if(snooz.length<10||![1,2].includes(snooz[0]))throw Error('Versão de BTSnooz não suportada.');
  const version=snooz[0], data=await inflate(snooz.slice(9),'deflate'), d=view(data);
  const headerBytes=version===1?7:9, types={16:4,17:2,18:3,23:5,32:1,33:2,34:3,45:5};
  let size=16;
  for(let p=0;p<data.length;){
    if(p+headerBytes>data.length)throw Error('Resumo Bluetooth truncado.');
    const len=d.getUint16(p,true);if(len<1||p+headerBytes+len-1>data.length)throw Error('Registro Bluetooth inválido.');
    if(types[data[p+headerBytes-1]])size+=24+len;
    if(size>MAX)throw Error('Registro reconstrúido acima do limite.');
    p+=headerBytes+len-1;
  }
  const out=new Uint8Array(size),v=view(out);
  out.set([98,116,115,110,111,111,112,0]);v.setUint32(8,1);v.setUint32(12,1002);
  let offset=16,t=0n;
  for(let p=0;p<data.length;){
    const len=d.getUint16(p,true),orig=version===2?d.getUint16(p+2,true):len,type=data[p+headerBytes-1];
    t+=BigInt(d.getUint32(p+headerBytes-5,true));
    if(types[type]){
      v.setUint32(offset,orig);v.setUint32(offset+4,len);v.setUint32(offset+8,type<32?1:0);v.setBigUint64(offset+16,t);
      out[offset+24]=types[type];out.set(data.subarray(p+headerBytes,p+headerBytes+len-1),offset+25);offset+=24+len;
    }
    p+=headerBytes+len-1;
  }
  return out;
}
// ZIP central directory: looks only at Bluetooth log files and the marked
// embedded summary in the main bugreport text. No file is uploaded.
export async function extractLogs(file){
  const first=new Uint8Array(await file.slice(0,16).arrayBuffer());
  if(isSnoop(first)){if(file.size>MAX)throw Error('Registro muito grande.');return [new Uint8Array(await file.arrayBuffer())];}
  const n=Math.min(file.size,65557),tail=new Uint8Array(await file.slice(file.size-n).arrayBuffer()),v=view(tail);
  let e=-1;for(let i=n-22;i>=0;i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===n){e=i;break;}
  if(e<0)throw Error('Selecione um relatório ZIP ou um registro btsnoop_hci.log.');
  const count=v.getUint16(e+10,true),cdSize=v.getUint32(e+12,true),cdOffset=v.getUint32(e+16,true);
  if(count===65535||cdSize>MAX||cdOffset+cdSize>file.size||v.getUint16(e+4,true)||v.getUint16(e+6,true))throw Error('Formato ZIP não suportado.');
  const cd=new Uint8Array(await file.slice(cdOffset,cdOffset+cdSize).arrayBuffer()), d=view(cd);
  const logs=[],texts=[];let candidates=0;
  for(let i=0,p=0;i<count;i++){
    if(p+46>cd.length||d.getUint32(p,true)!==0x02014b50)throw Error('Índice ZIP inválido.');
    const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),packed=d.getUint32(p+20,true),size=d.getUint32(p+24,true);
    const nameLen=d.getUint16(p+28,true),extra=d.getUint16(p+30,true),comment=d.getUint16(p+32,true),off=d.getUint32(p+42,true);
    const end=p+46+nameLen+extra+comment;if(end>cd.length)throw Error('Índice ZIP truncado.');
    const name=new TextDecoder().decode(cd.slice(p+46,p+46+nameLen));p=end;
    const isLog=/(^|\/)(?:btsnoop[^/]*|hci_snoop[^/]*)$/i.test(name);
    const isText=/^(?:bugreport|dumpstate)[^/]*\.txt$/i.test(name);
    if(isLog)candidates++;
    if((!isLog&&!isText)||flags&1||![0,8].includes(method)||off+30>file.size)continue;
    const limit=isText?256*1024*1024:MAX;
    if(size>limit||packed>limit)continue;
    const local=view(new Uint8Array(await file.slice(off,off+30).arrayBuffer()));
    if(local.getUint32(0,true)!==0x04034b50)continue;
    const start=off+30+local.getUint16(26,true)+local.getUint16(28,true);
    if(start+packed>file.size)continue;
    if(isText){texts.push({start,packed,method});continue;}
    if(logs.length>=8)continue;
    const bytes=new Uint8Array(await file.slice(start,start+packed).arrayBuffer());
    try{
      const log=method===0?bytes:await inflate(bytes,'deflate-raw');
      if(log.length===size&&isSnoop(log))logs.push(log);
    }catch{/* Continue checking other candidates. */}
  }
  // Include the embedded summary even when raw logs exist; some contain only headers.
  let summaryError=false;
  for(const entry of texts.slice(0,3)){
    try{
      let stream=file.slice(entry.start,entry.start+entry.packed).stream();
      if(entry.method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
      const encoded=await findSnooz(stream);
      if(encoded){logs.push(await decodeSnooz(encoded));break;}
    }catch{summaryError=true;}
  }
  if(!logs.length)throw Error('Não encontrei registros Bluetooth legíveis. Arquivos candidatos: '+candidates+'; textos examinados: '+Math.min(texts.length,3)+(summaryError?' (resumo indisponível ou inválido).':'.')+' Não envie o relatório completo.');
  return logs;
}
function frame(value){
  return value.length===20 && value.slice(3,19).reduce((s,b)=>s+b,0)%32===value[19];
}
// Only ATT application frames on a connection explicitly matched to the supplied BLE address.
// Retain no other packet contents, addresses, device names, or system diagnostics.
export function parseScale(log,mac){
  const target=macBytes(mac),d=view(log);
  if(!isSnoop(log)||d.getUint32(8)!==1||d.getUint32(12)!==1002)throw Error('Formato HCI não reconhecido.');
  const handles=new Map(),partials=new Map(),sessions=[];let found=0;
  for(let p=16;p+24<=log.length;){
    const original=d.getUint32(p),size=d.getUint32(p+4),flags=d.getUint32(p+8);const time=d.getBigUint64(p+16);
    if(!size||p+24+size>log.length)break;
    const b=log.subarray(p+24,p+24+size);p+=24+size;
    if(b[0]===4){
      if(b[1]===0x3e&&[1,10,41].includes(b[3])&&b.length>=14&&b[4]===0){
        const h=u16(b,5)&0xfff;handles.delete(h);partials.delete(h+':0');partials.delete(h+':1');
        // H4: type/event/length/subevent/status/handle/role/address type/address.
        // Address starts at byte 9.
        if(target.every((x,i)=>b[9+i]===x)){const s={start:time,packets:[],writes:0,results:0};handles.set(h,s);sessions.push(s);found++;}
      }else if(b[1]===5&&b.length>=7){const h=u16(b,4)&0xfff;handles.delete(h);partials.delete(h+':0');partials.delete(h+':1');}
      continue;
    }
    if(b[0]!==2||b.length<5)continue;
    const hf=u16(b,1),h=hf&0xfff,s=handles.get(h);if(!s)continue;
    const incoming=flags&1, key=h+':'+incoming, pb=(hf>>12)&3;
    let l2;
    if(original>size){partials.delete(key);continue;}
    if(pb===1){
      const part=partials.get(key);if(!part)continue;
      part.bytes.push(...b.slice(5));if(part.bytes.length<part.len)continue;
      l2=Uint8Array.from(part.bytes);partials.delete(key);
    }else{
      if(b.length<9)continue;
      const len=u16(b,5),cid=u16(b,7);partials.delete(key);if(cid!==4||len>4096)continue;
      l2=b.slice(9);
      if(l2.length<len){partials.set(key,{len,bytes:Array.from(l2)});continue;}
      l2=l2.slice(0,len);
    }
    if(l2.length<4)continue;
    const op=l2[0],outbound=!incoming&&[0x12,0x52].includes(op), inbound=!!incoming&&[0x1b,0x1d].includes(op);
    if(!outbound&&!inbound)continue;
    const value=l2.slice(3);
    // Captured protocol uses 20-byte frames and a 5-bit checksum.
    // Omit continuous live weight; keep status and result as protocol context.
    if(!frame(value))continue;
    if(inbound&&value[3]===0xa2)continue;
    if(inbound&&!(value[3]===0xa1||value[3]===0xa3||value[1]===26))continue;
    if(outbound)s.writes++;else s.results++;
    if(s.packets.length>=1000)continue;
    s.packets.push({ms:Number((time-s.start)/1000n),direction:outbound?'app_to_scale':'scale_to_app',att_handle:'0x'+u16(l2,1).toString(16),frame:hex(value)});
  }
  return {found,sessions:sessions.map(({packets,writes,results})=>({packets,writes,results}))};
}

if(typeof document!=='undefined'){
  const input=document.getElementById('file'),address=document.getElementById('address'),run=document.getElementById('run'),output=document.getElementById('output'),status=document.getElementById('status'),copy=document.getElementById('copy');
  run.onclick=async()=>{
    output.value='';copy.disabled=true;run.disabled=true;
    try{
      const mac=address.value.trim().toUpperCase();macBytes(mac);
      if(!input.files[0])throw Error('Selecione primeiro o arquivo do tablet.');
      status.textContent='Analisando somente no tablet…';
      const logs=await extractLogs(input.files[0]);
      const parsed=logs.map(log=>parseScale(log,mac));
      const found=parsed.reduce((s,p)=>s+p.found,0),sessions=parsed.flatMap(p=>p.sessions).filter(s=>s.packets.length);
      if(!found)throw Error('Não encontrei uma conexão com esse endereço nos registros. Confira o endereço Bluetooth e o horário do teste.');
      if(!sessions.length)throw Error('Conexão encontrada, mas não há quadros de dados válidos. O filtro do Android pode ter omitido os pacotes.');
      const writes=sessions.reduce((s,p)=>s+p.writes,0);
      output.value=JSON.stringify({version:2,source:'Relaxmedic HCI local',write_count:writes,sessions},null,2);copy.disabled=false;
      status.textContent=writes?'Pacotes separados. Confira e copie somente o resultado abaixo.':'Nenhum comando de escrita localizado. Copie o resultado para diagnóstico.';
    }catch(e){status.textContent=e.message||'Não foi possível ler o arquivo.';}
    finally{run.disabled=false;}
  };
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(output.value);status.textContent='Resultado copiado. Cole no chat.';}catch{output.focus();output.select();status.textContent='Selecione e copie o texto.';}};
}
