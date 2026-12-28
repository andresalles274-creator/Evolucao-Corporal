/* BodyScan 360 integration — the logged-in coach is the only writer.
   Android returns an encrypted result; never pass an auth session to the APK. */
const PAIR='ec.bodyscan.pair.v1', INBOX='ec.bodyscan.inbox.v1', NATIVE_PAIRS='ec.bodyscan.native-pairs.v1';
const lifetime=60*60*1000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const utf=new TextEncoder(), decoder=new TextDecoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const fields=[
 ['weight','Peso corporal','kg',300],['bmi','IMC','kg/m²',300],['fat_percent','Gordura corporal','%',100],['lean_percent','Massa magra','%',100],
 ['water_percent','Água corporal','%',100],['skeletal_muscle_percent','Músculo esquelético','%',100],['muscle_kg','Massa muscular','kg',300],
 ['fat_mass','Massa de gordura','kg',300],['bone_kg','Massa óssea','kg',300],['visceral_fat_index','Gordura visceral','índice',100],
 ['subcutaneous_fat_percent','Gordura subcutânea','%',100],['protein_percent','Proteína','%',100],['bmr_kcal','Metabolismo basal','kcal/dia',10000],['body_age','Idade corporal','anos',150]];
const segments=[['Braço direito','right_arm'],['Braço esquerdo','left_arm'],['Tronco','trunk'],['Perna direita','right_leg'],['Perna esquerda','left_leg']];
const specs=[...fields,...segments.flatMap(([name,key])=>[[key+'_kg',name+' · músculo','kg',300],[key+'_fat_kg',name+' · gordura','kg',300]])];
const get=(storage,key)=>{try{return JSON.parse(storage.getItem(key)||'null')}catch{return null}};
const clear=(storage)=>{storage.removeItem(PAIR);storage.removeItem(INBOX);storage.removeItem(NATIVE_PAIRS)};
const validProfile=p=>p&&Number.isInteger(p.age)&&p.age>=18&&p.age<=120&&Number.isInteger(p.height)&&p.height>=100&&p.height<=250&&['male','female'].includes(p.sex)&&['normal','athlete'].includes(p.mode);
export function createPair({coachId,student,mode,reference,measurementProfile},storage=localStorage,now=Date.now(),nativeBridge=false){
 if(!uuid.test(coachId)||!uuid.test(student?.user_id))throw Error('Selecione um aluno válido.');
 const profile=measurementProfile===undefined?{age:Number(student.age),height:Number(student.height_cm),sex:student.gender,mode}:{age:Number(measurementProfile?.age),height:Number(measurementProfile?.height),sex:measurementProfile?.sex,mode};
 if(!validProfile(profile))throw Error('Confira a idade (18+), altura em centímetros inteiros e sexo no perfil da medição.');
 const weight=Number(reference);
 if(!Number.isFinite(weight)||weight<=0||weight>300)throw Error('Informe o peso de referência.');
 if(get(storage,INBOX))throw Error('Existe uma leitura aguardando envio. Resolva-a primeiro.');
 const pair={id:crypto.randomUUID(),key:b64(crypto.getRandomValues(new Uint8Array(32))),coachId,studentId:student.user_id,profile,created:now};
 if(nativeBridge){
  const prior=get(storage,PAIR), archived=get(storage,NATIVE_PAIRS)||[];
  const live=(Array.isArray(archived)?archived:[]).filter(x=>x&&uuid.test(x.id)&&now-x.created<lifetime);
  if(prior&&uuid.test(prior.id)&&now-prior.created<lifetime&&!live.some(x=>x.id===prior.id))live.push(prior);
  storage.setItem(NATIVE_PAIRS,JSON.stringify(live.slice(-8)));
 }
 storage.setItem(PAIR,JSON.stringify(pair));
 const data=b64(utf.encode(JSON.stringify({id:pair.id,key:pair.key,expires:now+lifetime,profile,name:String(student.full_name||'Aluno').slice(0,60),reference:weight})));
 return 'intent://scan#Intent;scheme=ecbodyscan;package=com.evolucaocorporal.bodyscan.premium.integration;S.ec_pair='+data+';end';
}
export function captureReturn({storage=localStorage,location:loc=location,history:hist=history,nativeBridge=typeof navigator!=='undefined'&&hasNativeBodyScanBridge(navigator.userAgent)}={}){
 const hash=String(loc.hash||'');
 if(!hash.startsWith('#ec_bodyscan='))return false;
 const payload=hash.slice(13);hist.replaceState(null,'',loc.pathname+loc.search);
 if(!/^[-_a-zA-Z0-9.]{60,35000}$/.test(payload))return false;
 let pair=get(storage,PAIR);
 if(nativeBridge&&(!pair||!payload.startsWith(pair.id+'.'))){
  const archived=get(storage,NATIVE_PAIRS);
  const prior=Array.isArray(archived)?archived.find(x=>x&&payload.startsWith(x.id+'.')&&Date.now()-x.created<lifetime):null;
  if(prior&&!get(storage,INBOX)){pair=prior;storage.setItem(PAIR,JSON.stringify(prior));}
 }
 if(!pair||Date.now()-pair.created>lifetime||!payload.startsWith(pair.id+'.'))return false;
 const existing=get(storage,INBOX);if(existing&&existing!==payload)return false;
 storage.setItem(INBOX,JSON.stringify(payload));
 if(nativeBridge)storage.setItem('ec.bodyscan.delivery.v1',pair.id);
 return true;
}
export function normalizeResult(input,paired,now=Date.now()){
 if(!input||input.source!=='BodyScan 360'||input.algorithm_wire!==37||input.raw_count!==10||
  input.complete!==true||input.device_verified!==true||input.ack!==true||input.receipt!==true||input.engine!==true||
  !validProfile(input.profile)||!validProfile(paired.profile)||['age','height','sex','mode'].some(k=>input.profile[k]!==paired.profile[k]))throw Error('Leitura, perfil ou protocolo não confirmados.');
 const measured=Date.parse(input.measured_at);
 if(!Number.isFinite(measured)||measured<paired.created-60000||measured>now+60000||now-paired.created>lifetime)throw Error('A leitura expirou. Inicie uma nova avaliação.');
 const metrics={};
 for(const [key,,unit,max] of specs){
  const item=input.metrics?.[key];if(item==null)continue;
  if(typeof item.value!=='number'||!Number.isFinite(item.value)||item.value<0||item.value>max)throw Error('Marcador inválido: '+key);
  const expected=key==='weight'?'Bluetooth':key==='bmi'?'Calculado: peso e altura do perfil':'Motor local RelaxFit · em validação';
  if(item.source!==expected)throw Error('Origem não confirmada: '+key);
  metrics[key]={value:item.value,source:expected};
 }
 const w=metrics.weight?.value, bmi=metrics.bmi?.value;
 if(!(w>0)||!Number.isFinite(bmi)||Math.abs(bmi-w/(paired.profile.height/100)**2)>.06||Object.keys(metrics).length<3)throw Error('Resultado incompleto.');
 for(const [key,,unit] of specs)if(unit==='kg'&&metrics[key]?.value>w+.02)throw Error('Massa inválida.');
 return {id:paired.id,user_id:paired.studentId,created_by:paired.coachId,measured_at:new Date(measured).toISOString(),profile:paired.profile,metrics,algorithm_wire:37,validation:'experimental'};
}
export async function decodeInbox({storage=localStorage,coachId,students,now=Date.now()}){
 const pair=get(storage,PAIR), payload=get(storage,INBOX);
 if(!payload)return null;
 if(!pair||pair.coachId!==coachId||!students.some(s=>s.user_id===pair.studentId&&s.is_active!==false))throw Error('Volte à conta do coach que iniciou a avaliação.');
 if(now-pair.created>lifetime){clear(storage);throw Error('Leitura expirada. Inicie outra avaliação.')}
 const [id,iv,cipher,...rest]=payload.split('.');
 if(id!==pair.id||rest.length||!iv||!cipher||from64(iv).length!==12)throw Error('Retorno inválido.');
 const key=await crypto.subtle.importKey('raw',from64(pair.key),'AES-GCM',false,['decrypt']);
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(iv),additionalData:utf.encode(id)},key,from64(cipher));
 const raw=JSON.parse(decoder.decode(plain));
 return normalizeResult(raw,pair,now);
}
export async function saveInbox({db,coachId,students,storage=localStorage,active=()=>true}){
 const row=await decodeInbox({storage,coachId,students});if(!row||!active())return null;
 const result=await db.from('bodyscan_assessments').insert(row).select('id,user_id').single();
 if(result.error){
  // Safe retry after a lost response; never overwrite a saved evaluation.
  const prior=await db.from('bodyscan_assessments').select('id,user_id').eq('id',row.id).maybeSingle();
  if(prior.error||prior.data?.id!==row.id||prior.data?.user_id!==row.user_id)throw Error('Não foi possível salvar. A leitura permanece pendente neste navegador.');
 }else if(result.data?.id!==row.id||result.data?.user_id!==row.user_id)throw Error('Gravação não confirmada.');
 if(get(storage,PAIR)?.id===row.id)clear(storage);
 return row;
}
export const hasInbox=(storage=localStorage)=>Boolean(get(storage,INBOX));
export const discardInbox=(storage=localStorage)=>clear(storage);
const format=(v,u)=>typeof v==='number'?v.toLocaleString('pt-BR',{maximumFractionDigits:u==='kg'?2:u==='%'||u==='kg/m²'?1:0})+' '+u:'—';
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
const button=(text,handler,cls='btn btn-ghost')=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',handler);return b};
const note='Estimativas de composição corporal em validação com RelaxFit. Não constituem diagnóstico. Campos sem dados permanecem vazios.';
const date=x=>new Date(x).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
function reportBody(row,student,simple){
 const content=el('article',null,'bs-report-paper'+(simple?' bs-simple':''));
 content.append(el('h2','Evolução Corporal • BodyScan 360'),el('h3',simple?'Resumo da avaliação':'Relatório de composição corporal'),el('p',(student.full_name||'Aluno')+' · '+date(row.measured_at)),el('p',row.profile.age+' anos · '+row.profile.height+' cm · '+(row.profile.sex==='female'?'Feminino':'Masculino')+' · '+(row.profile.mode==='athlete'?'Atleta':'Normal')));
 const metrics=el('div',null,'bs-metrics');
 for(const [k,label,unit] of fields){const card=el('div',null,'bs-metric');card.append(el('small',label),el('strong',format(row.metrics[k]?.value,unit)));if(!simple)card.append(el('small',row.metrics[k]?.source||'Não disponível'));metrics.append(card)}
 content.append(metrics,el('h3','Análise segmentar'));
 const table=el('table'),head=el('tr');for(const t of ['Região','Músculo','Gordura'])head.append(el('th',t));table.append(head);
 for(const [name,k] of segments){const tr=el('tr');tr.append(el('td',name),el('td',format(row.metrics[k+'_kg']?.value,'kg')),el('td',format(row.metrics[k+'_fat_kg']?.value,'kg')));table.append(tr)}
 content.append(table,el('p',note,'bs-note'));return content;
}
// Minimal offline PDF writer; all report numbers come from the stored assessment.
export function reportPdf(row,student,simple=false){
 const pageW=595,pageH=842,ops=[];
 const winAnsi=s=>Array.from(String(s)).map(c=>{const n=c.codePointAt(0);return n<=255?c:c==='—'?'–':c==='·'?'·':'?'}).join('').replaceAll('–','-');
 const esc=s=>winAnsi(s).replace(/([\\()])/g,'\\$1').replace(/[\r\n]/g,' ');
 const txt=(x,y,value,size=10,bold=false,color='0.10 0.20 0.27')=>ops.push('BT /'+(bold?'F2':'F1')+' '+size+' Tf '+color+' rg 1 0 0 1 '+x+' '+(pageH-y)+' Tm ('+esc(value)+') Tj ET');
 const box=(x,y,w,h,color)=>ops.push(color+' rg '+x+' '+(pageH-y-h)+' '+w+' '+h+' re f');
 box(0,0,pageW,104,'0.06 0.13 0.19');
 txt(34,28,'EVOLUÇÃO CORPORAL  |  BODYSCAN 360',12,true,'0.90 0.76 0.45');
 txt(34,53,simple?'Resumo da avaliação':'Relatório de composição corporal',20,true,'1 1 1');
 txt(34,75,String(student.full_name||'Aluno').slice(0,65)+'  |  '+date(row.measured_at),10,false,'0.90 0.94 0.96');
 txt(34,91,row.profile.age+' anos  ·  '+row.profile.height+' cm  ·  '+(row.profile.sex==='female'?'Feminino':'Masculino')+'  ·  '+(row.profile.mode==='athlete'?'Atleta':'Normal'),10,false,'0.90 0.94 0.96');
 txt(34,127,'COMPOSIÇÃO CORPORAL',12,true);
 const columns=simple?2:2, gap=12, width=(pageW-68-gap)/columns,height=simple?34:52;
 fields.forEach(([k,label,unit],i)=>{
  const x=34+(i%columns)*(width+gap),y=140+Math.floor(i/columns)*(height+5);
  box(x,y,width,height,'0.94 0.97 0.98');txt(x+10,y+15,label,10,true);
  txt(x+10,y+(simple?28:33),format(row.metrics[k]?.value,unit),simple?11:15,true,'0.09 0.37 0.46');
  if(!simple)txt(x+10,y+46,row.metrics[k]?.source||'Não disponível',8);
 });
 let y=140+Math.ceil(fields.length/columns)*(height+5)+15;
 txt(34,y,'ANÁLISE SEGMENTAR',12,true);y+=12;
 box(34,y,pageW-68,22,'0.10 0.26 0.34');txt(43,y+15,'Região',10,true,'1 1 1');txt(290,y+15,'Músculo',10,true,'1 1 1');txt(420,y+15,'Gordura',10,true,'1 1 1');y+=22;
 for(const [name,k] of segments){box(34,y,pageW-68,23,'0.94 0.97 0.98');txt(43,y+15,name,10);txt(290,y+15,format(row.metrics[k+'_kg']?.value,'kg'),10,true);txt(420,y+15,format(row.metrics[k+'_fat_kg']?.value,'kg'),10,true);y+=25;}
 y+=12;txt(34,y,'Estimativas de composição corporal em validação com RelaxFit. Não constituem diagnóstico.',9);txt(34,y+13,'Campos sem dados permanecem vazios. Relatório destinado à pessoa avaliada.',9);
 const stream=ops.join('\n')+'\n',objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'];
 let pdf='%PDF-1.4\n',offsets=[0];objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
 const start=pdf.length;pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n';for(const o of offsets.slice(1))pdf+=String(o).padStart(10,'0')+' 00000 n \n';pdf+='trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
 return Uint8Array.from(pdf,c=>c.charCodeAt(0));
}
function downloadPdf(row,student,simple){
 const file=new File([reportPdf(row,student,simple)],simple?'BodyScan360-Resumo.pdf':'BodyScan360-Relatorio.pdf',{type:'application/pdf'});
 const url=URL.createObjectURL(file),a=el('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function sharePdf(row,student,simple){
 const file=new File([reportPdf(row,student,simple)],simple?'BodyScan360-Resumo.pdf':'BodyScan360-Relatorio.pdf',{type:'application/pdf'});
 try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'Relatório BodyScan 360'});return}}catch(err){if(err.name==='AbortError')return}
 downloadPdf(row,student,simple);
}
function openReport(row,student){
 const dlg=el('dialog',null,'bs-report-dialog'),controls=el('div',null,'bs-controls'),paper=el('div');
 let simple=false;const update=()=>{paper.replaceChildren(reportBody(row,student,simple));standard.setAttribute('aria-pressed',String(!simple));summary.setAttribute('aria-pressed',String(simple))};
 const standard=button('Layout padrão',()=>{simple=false;update()}),summary=button('Layout simples',()=>{simple=true;update()});
 controls.append(standard,summary,button('Baixar PDF',()=>downloadPdf(row,student,simple),'btn btn-primary'),button('Compartilhar',()=>void sharePdf(row,student,simple)),button('Imprimir',()=>window.print()),button('Fechar',()=>dlg.close()));
 dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.append(controls,paper);document.body.append(dlg);update();dlg.showModal();
}

/* Saved readings use the same visual language as the BodyScan measurement screen.
   The scale and colors are purely visual, not clinical reference ranges. */
const dialKeys=['weight','fat_percent','lean_percent','skeletal_muscle_percent','water_percent','muscle_kg'];
const metricValue=(row,key)=>{const v=row?.metrics?.[key]?.value;return typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null};
const decimals=u=>u==='kg'?2:u==='%'||u==='kg/m²'?1:0;
const displayNumber=(v,u)=>v===null?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:decimals(u),maximumFractionDigits:decimals(u)});
const sourceLabel=(row,key)=>metricValue(row,key)===null?'Não disponível':key==='weight'?'Bluetooth':key==='bmi'?'Calculado pelo perfil':'Estimativa local';
function comparison(row,previous,key,unit){
 const v=metricValue(row,key),p=metricValue(previous,key);
 if(v===null||p===null)return null;
 const d=Number((v-p).toFixed(decimals(unit)));
 return el('small',(d>0?'+':'')+displayNumber(d,unit)+' '+unit+' vs. anterior','bs-delta');
}
function metricCard(row,previous,[key,label,unit,max],dial){
 const value=metricValue(row,key),card=el('article',null,'bs-dashboard-card '+(dial?'bs-dial-card':'bs-compact-card'));
 card.dataset.metric=key;
 card.append(el('h5',label));
 const number=el('div',null,'bs-reading-value');
 number.append(el('strong',displayNumber(value,unit)),el('span',value===null?'':unit));
 if(dial){
  const visual=el('div',null,'bs-dial-visual'),decor=el('div',null,'bs-dial-decor');
  decor.setAttribute('aria-hidden','true');decor.style.setProperty('--bs-sweep',((value===null?0:Math.min(max,value)/max)*180)+'deg');
  if(key==='weight'||key==='muscle_kg')decor.classList.add('bs-dial-gold');
  if(value===null)decor.classList.add('bs-dial-empty');
  decor.append(el('div',null,'bs-dial-ticks'),el('div',null,'bs-dial-arc'),el('div',null,'bs-dial-pointer'));
  visual.append(decor,number);card.append(visual);
  const scale=el('div',null,'bs-dial-scale');scale.setAttribute('aria-hidden','true');scale.append(el('span','0'),el('span',String(max)));card.append(scale);
 }else{card.append(number)}
 const foot=el('div',null,'bs-reading-foot'),source=el('small',sourceLabel(row,key));
 source.title=row.metrics?.[key]?.source||'Sem valor registrado';foot.append(source);
 const delta=comparison(row,previous,key,unit);if(delta)foot.append(delta);card.append(foot);return card;
}
function segmentPanel(row,previous){
 const section=el('section',null,'bs-segment-panel'),heading=el('div',null,'bs-dash-heading');heading.append(el('h4','Análise corporal segmentar'),el('small','Valores em kg'));section.append(heading);
 const stage=el('div',null,'bs-body-stage');
 const anatomy=el('div',null,'bs-body-anatomy'),img=el('img');
 img.src=new URL('./bodyscan-assets/reference-hologram-idle.png',import.meta.url).href;
 img.alt='Ilustração anatômica frontal';img.loading='lazy';img.decoding='async';
 anatomy.append(img);stage.append(anatomy);
 for(const [label,key] of segments){
  const card=el('article',null,'bs-segment-card bs-seg-'+key);card.dataset.segment=key;
  card.append(el('h5',label));
  for(const [title,k,cls] of [['Músculo',key+'_kg','bs-seg-muscle'],['Gordura',key+'_fat_kg','bs-seg-fat']]){
   const group=el('div',null,cls);group.dataset.metric=k;group.append(el('small',title),el('strong',format(metricValue(row,k),'kg')));
   const delta=comparison(row,previous,k,'kg');if(delta)group.append(delta);card.append(group);
  }
  stage.append(card);
 }
 section.append(stage,el('p',segments.flatMap(([,k])=>[k+'_kg',k+'_fat_kg']).filter(k=>metricValue(row,k)!==null).length+' de 10 valores segmentares disponíveis. Ilustração anatômica, não exame de imagem.','bs-dashboard-note'));return section;
}
function bodyScanDashboard(row,previous,student,active){
 const panel=el('div',null,'bs-dashboard');
 const head=el('div',null,'bs-dashboard-header'),titles=el('div',null,'bs-dashboard-title');
 titles.append(el('h4','Composição corporal'),el('p',date(row.measured_at),'bs-dashboard-date'));
 const action=button('Relatórios',()=>{if(active())openReport(row,student)},'bs-report-action');head.append(titles,action);panel.append(head);
 const summary=el('div',null,'bs-dashboard-summary'),profile=row.profile;
 if(profile)summary.append(el('span',[profile.age+' anos',profile.height+' cm',profile.sex==='female'?'Feminino':'Masculino',profile.mode==='athlete'?'Atleta':'Normal'].join(' · ')));
 summary.append(el('span',specs.filter(([k])=>metricValue(row,k)!==null).length+' de '+specs.length+' indicadores disponíveis'));
 if(previous)summary.append(el('span','Comparação: '+date(previous.measured_at)));else summary.append(el('span','Sem avaliação anterior para comparar'));
 panel.append(summary);
 const grid=el('div',null,'bs-dial-grid');
 for(const key of dialKeys)grid.append(metricCard(row,previous,fields.find(f=>f[0]===key),true));
 panel.append(grid);
 panel.append(el('h4','Indicadores complementares','bs-dash-section-title'));
 const extra=el('div',null,'bs-compact-grid');
 for(const field of fields.filter(f=>!dialKeys.includes(f[0])))extra.append(metricCard(row,previous,field,false));
 panel.append(extra,segmentPanel(row,previous),el('p','Escalas dos marcadores apenas visuais. '+note,'bs-dashboard-note'));
 return panel;
}
export function renderBodyScanHistory(history,rows,student,active){
 history.replaceChildren(el('h3','Histórico de bioimpedância'));
 if(!rows.length){history.append(el('p','Nenhuma avaliação BodyScan registrada.','sub'));return;}
 const pickerLabel=el('label','Avaliação exibida','bs-history-select'),picker=el('select');
 picker.name='bs_assessment';picker.setAttribute('aria-label','Avaliação exibida');
 rows.forEach((row,i)=>{const o=el('option',date(row.measured_at)+' · '+format(metricValue(row,'weight'),'kg')+(i===0?' · mais recente':''));o.value=String(i);picker.append(o)});
 pickerLabel.append(picker);history.append(pickerLabel);
 const target=el('div',null,'bs-dashboard-host');history.append(target);
 const show=()=>{if(!active())return;const i=Number(picker.value);if(!Number.isInteger(i)||!rows[i])return;target.replaceChildren(bodyScanDashboard(rows[i],rows[i+1],student,active));};
 picker.addEventListener('change',show);show();
}

export const isAndroidWebView=(ua='')=>/Android/i.test(ua)&&/(;\s*wv\b|Version\/4\.0.+Chrome\/)/i.test(ua);
export const hasNativeBodyScanBridge=(ua='')=>isAndroidWebView(ua)&&/(?:^|\s)ECBodyScanBridge\/1(?:\s|$)/.test(ua);
export async function mountBodyScanRecords(host,{db,student,coachId,active,reference,notify}){
 const id=student?.user_id;if(!id||!active())return;
 host.replaceChildren(el('h2','BodyScan 360'),el('p',note,'sub'));
 if(coachId){
  const form=el('form',null,'bs-launch-form');
  function numberField(name,title,min,max,step,value){
   const label=el('label',title),input=el('input');input.type='number';input.name=name;input.min=String(min);input.max=String(max);input.step=String(step);input.required=true;
   if(value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=min&&Number(value)<=max)input.value=String(value);
   label.append(input);return {label,input};
  }
  function selectField(name,title,options,initial){
   const label=el('label',title),input=el('select');input.name=name;input.required=true;
   for(const [v,t] of options){const o=el('option',t);o.value=v;input.append(o)}
   if(options.some(([v])=>v===initial))input.value=initial;
   label.append(input);return {label,input};
  }
  const age=numberField('age','Idade (anos)',18,120,1,student.age);
  const height=numberField('height','Altura (cm)',100,250,1,student.height_cm);
  const sex=selectField('sex','Sexo do perfil',[['','Selecione'],['female','Feminino'],['male','Masculino']],student.gender);
  const mode=selectField('mode','Modo da bioimpedância',[['','Selecione'],['normal','Normal'],['athlete','Atleta']],'');
  const weight=numberField('reference','Peso de referência (kg)',1,300,.01,reference);
  const input=weight.input;
  const nativeBridge=hasNativeBodyScanBridge(navigator.userAgent);const embedded=isAndroidWebView(navigator.userAgent)&&!nativeBridge;const launch=el('button','Iniciar leitura no BodyScan 360 Integrado','btn btn-primary');launch.type='submit';launch.disabled=embedded;form.append(age.label,height.label,sex.label,mode.label,weight.label,el('p','Confira os dados da pessoa selecionada. Ajustes aqui valem só para esta avaliação e não modificam o cadastro do aluno.','bs-profile-note sub'),launch);
  form.addEventListener('submit',e=>{e.preventDefault();if(!active()||embedded||!form.reportValidity())return;try{
    const measurementProfile={age:age.input.value,height:height.input.value,sex:sex.input.value};
    const modeValue=mode.input.value;
    if(!confirm('Iniciar avaliação para '+(student.full_name||'este aluno')+'?\n'+measurementProfile.age+' anos · '+measurementProfile.height+' cm · '+(measurementProfile.sex==='female'?'Feminino':'Masculino')+' · '+(modeValue==='athlete'?'Atleta':'Normal')+' · '+input.value+' kg de referência.\nConfirme os dados e a autorização da pessoa avaliada.'))return;
    location.href=createPair({coachId,student,mode:modeValue,reference:input.value,measurementProfile},localStorage,Date.now(),nativeBridge);
  }catch(err){notify(err.message,true)}});
  host.append(form,el('p',embedded?'Esta versão do APK não suporta a leitura integrada. Use o Evolução Corporal Integrado 1.2.0 ou abra o Evolução Corporal no Chrome do tablet.':nativeBridge?'A leitura abre o BodyScan dentro deste aplicativo. O resultado retorna à ficha escolhida.':'Use o Chrome do tablet com o BodyScan 360 Integrado 0.7 instalado. O retorno precisa ocorrer no mesmo navegador que iniciou a leitura.','sub'));
 }
 const history=el('div',null,'bs-history');host.append(history);history.textContent='Carregando avaliações…';
 try{
  const r=await db.from('bodyscan_assessments').select('id,measured_at,profile,metrics,validation').eq('user_id',id).order('measured_at',{ascending:false}).limit(100);
  if(!host.isConnected||!active())return;if(r.error)throw Error('Não foi possível consultar o histórico.');
  renderBodyScanHistory(history,r.data||[],student,active);
 }catch(err){if(host.isConnected&&active())history.textContent=err.message}
}
