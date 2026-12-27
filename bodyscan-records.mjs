/* BodyScan 360 integration — the logged-in coach is the only writer.
   Android returns an encrypted result; never pass an auth session to the APK. */
const PAIR='ec.bodyscan.pair.v1', INBOX='ec.bodyscan.inbox.v1';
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
const clear=(storage)=>{storage.removeItem(PAIR);storage.removeItem(INBOX)};
const validProfile=p=>p&&Number.isInteger(p.age)&&p.age>=18&&p.age<=120&&Number.isInteger(p.height)&&p.height>=100&&p.height<=250&&['male','female'].includes(p.sex)&&['normal','athlete'].includes(p.mode);
export function createPair({coachId,student,mode,reference},storage=localStorage,now=Date.now()){
 if(!uuid.test(coachId)||!uuid.test(student?.user_id))throw Error('Selecione um aluno válido.');
 const profile={age:Number(student.age),height:Number(student.height_cm),sex:student.gender,mode};
 if(!validProfile(profile))throw Error('Confira a idade (18+), altura e sexo na ficha do aluno antes da leitura.');
 const weight=Number(reference);
 if(!Number.isFinite(weight)||weight<=0||weight>300)throw Error('Informe o peso de referência.');
 if(get(storage,INBOX))throw Error('Existe uma leitura aguardando envio. Resolva-a primeiro.');
 const pair={id:crypto.randomUUID(),key:b64(crypto.getRandomValues(new Uint8Array(32))),coachId,studentId:student.user_id,profile,created:now};
 storage.setItem(PAIR,JSON.stringify(pair));
 const data=b64(utf.encode(JSON.stringify({id:pair.id,key:pair.key,expires:now+lifetime,profile,name:String(student.full_name||'Aluno').slice(0,60),reference:weight})));
 return 'intent://scan#Intent;scheme=ecbodyscan;package=com.evolucaocorporal.bodyscan.premium.integration;S.ec_pair='+data+';end';
}
export function captureReturn({storage=localStorage,location:loc=location,history:hist=history}={}){
 const hash=String(loc.hash||'');
 if(!hash.startsWith('#ec_bodyscan='))return false;
 const payload=hash.slice(13);hist.replaceState(null,'',loc.pathname+loc.search);
 const pair=get(storage,PAIR);
 if(!pair||Date.now()-pair.created>lifetime||!payload.startsWith(pair.id+'.')||!/^[-_a-zA-Z0-9.]{60,35000}$/.test(payload))return false;
 storage.setItem(INBOX,JSON.stringify(payload));return true;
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
function openReport(row,student){
 const dlg=el('dialog',null,'bs-report-dialog'),controls=el('div',null,'bs-controls'),paper=el('div');
 let simple=false;const update=()=>{paper.replaceChildren(reportBody(row,student,simple));standard.setAttribute('aria-pressed',String(!simple));summary.setAttribute('aria-pressed',String(simple))};
 const standard=button('Layout padrão',()=>{simple=false;update()}),summary=button('Layout simples',()=>{simple=true;update()});
 controls.append(standard,summary,button('Imprimir / salvar PDF',()=>window.print(),'btn btn-primary'),button('Fechar',()=>dlg.close()));
 dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.append(controls,paper);document.body.append(dlg);update();dlg.showModal();
}
export async function mountBodyScanRecords(host,{db,student,coachId,active,reference,notify}){
 const id=student?.user_id;if(!id||!active())return;
 host.replaceChildren(el('h2','BodyScan 360'),el('p',note,'sub'));
 if(coachId){
  const form=el('form',null,'bs-launch-form'),label=el('label','Modo da bioimpedância'),mode=el('select');
  for(const [v,t] of [['','Selecione'],['normal','Normal'],['athlete','Atleta']]){const o=el('option',t);o.value=v;mode.append(o)}
  mode.required=true;label.append(mode);const wt=el('label','Peso de referência (kg)'),input=el('input');input.type='number';input.min='1';input.max='300';input.step='.01';input.required=true;if(Number(reference)>0)input.value=reference;wt.append(input);
  const launch=el('button','Iniciar leitura no BodyScan','btn btn-primary');launch.type='submit';form.append(label,wt,launch);
  form.addEventListener('submit',e=>{e.preventDefault();if(!active()||!form.reportValidity())return;try{
    if(!confirm('Iniciar avaliação para '+(student.full_name||'este aluno')+'? Confirme que a pessoa autorizou o registro de seus dados.'))return;
    location.href=createPair({coachId,student,mode:mode.value,reference:input.value});
  }catch(err){notify(err.message,true)}});
  host.append(form,el('p','Abra no Chrome do tablet com o BodyScan 360 Integrado instalado. A versão anterior continua independente.','sub'));
 }
 const history=el('div',null,'bs-history');host.append(history);history.textContent='Carregando avaliações…';
 try{
  const r=await db.from('bodyscan_assessments').select('id,measured_at,profile,metrics,validation').eq('user_id',id).order('measured_at',{ascending:false}).limit(100);
  if(!host.isConnected||!active())return;if(r.error)throw Error('Não foi possível consultar o histórico.');
  history.replaceChildren(el('h3','Histórico de bioimpedância'));
  const rows=r.data||[];if(!rows.length){history.append(el('p','Nenhuma avaliação BodyScan registrada.','sub'));return}
  const chart=el('div',null,'bs-trends');for(const [k,t,u] of [['weight','Peso','kg'],['fat_percent','Gordura','%'],['muscle_kg','Massa muscular','kg']]){
    const points=rows.slice(0,8).reverse().filter(x=>Number.isFinite(x.metrics?.[k]?.value));
    const line=el('div',null,'bs-trend');line.append(el('strong',t));const values=el('div',null,'bs-trend-values');
    const max=Math.max(1,...points.map(x=>x.metrics[k].value));for(const p of points){const item=el('div',null,'bs-trend-item');const bar=el('span');bar.style.height=Math.max(2,60*p.metrics[k].value/max)+'px';bar.title=date(p.measured_at)+': '+format(p.metrics[k].value,u);item.append(bar,el('small',format(p.metrics[k].value,u)));values.append(item)}line.append(values);chart.append(line)
  }history.append(chart);
  for(const row of rows){const b=button(date(row.measured_at)+' · '+format(row.metrics.weight?.value,'kg')+' · Ver relatórios',()=>{if(active())openReport(row,student)});b.classList.add('bs-history-row');history.append(b)}
 }catch(err){if(host.isConnected&&active())history.textContent=err.message}
}
