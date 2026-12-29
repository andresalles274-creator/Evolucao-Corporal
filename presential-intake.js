import {intakeSections} from './intake-fields.js?v=1.0.0';
import {mountAdipometry} from './adipometry.js?v=1.2.1';
import {mountBodyScanRecords} from './bodyscan-records.mjs?v=1.0.4';
const validWeight=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=1&&Number(v)<=500;
// Manual measurements and measured Bluetooth weight only; never use estimated body-age or other metrics.
export function latestWeight(manual=[],scans=[]){
 const choices=[
  ...manual.filter(r=>validWeight(r.weight)).map(r=>({weight:Number(r.weight),date:r.assessment_date,sort:String(r.assessment_date||'')+'T'+String(r.created_at||'').slice(11),source:'Medidas corporais'})),
  ...scans.filter(r=>validWeight(r.metrics?.weight?.value)).map(r=>({weight:Number(r.metrics.weight.value),date:String(r.measured_at||'').slice(0,10),sort:String(r.measured_at||''),source:'BodyScan 360'}))
 ];
 return choices.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date)).sort((a,b)=>b.sort.localeCompare(a.sort))[0]||null;
}
async function readReferenceWeight(db,id){
 const [manual,scans]=await Promise.allSettled([
  Promise.resolve().then(()=>db.from('measurements').select('assessment_date,created_at,weight').eq('user_id',id).order('assessment_date',{ascending:false}).order('created_at',{ascending:false}).limit(10)),
  Promise.resolve().then(()=>db.from('bodyscan_assessments').select('measured_at,metrics').eq('user_id',id).order('measured_at',{ascending:false}).limit(10))
 ]);
 const rows=r=>r.status==='fulfilled'&&!r.value.error&&Array.isArray(r.value.data)?r.value.data:[];
 return {ref:latestWeight(rows(manual),rows(scans)),incomplete:[manual,scans].some(r=>r.status!=='fulfilled'||r.value?.error)};
}
export function createPresentialIntake({db,students=()=>[],authorized,exit,notify}){
 let host=null,coach=null,selected=null,rows=[],attachments=[],data={},notes='',consent=false,linkedStudent=null,openRequest=0,referenceRequest=0,draftTarget=null,savingVisit=false;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const active=()=>host?.isConnected&&authorized()===coach;
 const field=f=>{const v=data[f.key]??'',attrs=`name="${esc(f.key)}" ${f.required?'required':''} ${f.maxlength?'maxlength="'+f.maxlength+'"':''} ${f.min!==undefined?'min="'+f.min+'"':''} ${f.max!==undefined?'max="'+f.max+'"':''} ${f.step?'step="'+(f.key==='weight'?0.01:f.step)+'"':''}`;return `<label class="pi-field"><span>${esc(f.label)}</span>${f.options?`<select ${attrs}>${f.options.map(([val,label])=>`<option value="${esc(val)}" ${String(v)===String(val)?'selected':''}>${esc(label)}</option>`).join('')}</select>`:f.type==='textarea'?`<textarea ${attrs} rows="3">${esc(v)}</textarea>`:`<input type="${esc(f.type||'text')}" ${attrs} value="${esc(v)}">`}</label>`;};

 function drawBodyScan(){
  if(!active())return;
  const section=host.querySelector('#pi-bodyscan'),link=host.querySelector('[name=__student]');
  const candidates=students().filter(s=>s.user_id&&s.is_active!==false);
  const initial=candidates.some(s=>s.user_id===link.value)?link.value:'';
  section.innerHTML='<div class="pi-bodyscan-card pi-bodyscan-integrated"><h3>BodyScan 360 Integrado · 0.7</h3><p>Bioimpedância Bluetooth, histórico e relatórios na ficha do aluno.</p><div class="pi-bs-choice"></div><div class="pi-bs-records"></div></div>';
  const choice=section.querySelector('.pi-bs-choice'),target=section.querySelector('.pi-bs-records');
  const label=document.createElement('label');label.className='pi-field';label.textContent='Selecionar aluno para esta bioimpedância';
  const picker=document.createElement('select');picker.id='pi-bs-student';
  picker.append(new Option('Escolha um aluno cadastrado',''));
  for(const s of candidates)picker.append(new Option(s.full_name||'Aluno',s.user_id));
  picker.value=initial;label.append(picker);choice.append(label);
  const p=document.createElement('p');p.textContent='Acesso independente: não precisa salvar o atendimento. A leitura vai somente para a ficha do aluno selecionado.';choice.append(p);
  function choose(id){
   target.replaceChildren();
   const student=candidates.find(s=>s.user_id===id);if(!student)return;
   const box=document.createElement('div');target.append(box);
   const intact=()=>active()&&box.isConnected&&picker.value===id&&students().some(s=>s.user_id===id&&s.is_active!==false);
   // Use the attendance weight only if both selections identify the same student.
   const reference=link.value===id?host.querySelector('[name=weight]')?.value:undefined;
   void mountBodyScanRecords(box,{db,student,coachId:coach,active:intact,reference,notify});
   const input=box.querySelector('[name=reference]');
   if(input&&!input.value){
    let edited=false;input.addEventListener('input',()=>{edited=true;},{once:true});
    void readReferenceWeight(db,id).then(({ref})=>{
     if(intact()&&input.isConnected&&!edited&&!input.value&&ref&&ref.weight<=300) input.value=String(ref.weight);
    });
   }
  }
  picker.onchange=()=>choose(picker.value);
  if(initial)choose(initial);
 }
 function listHtml(){return rows.map(r=>`<button type="button" data-visit="${esc(r.id)}" class="${r.id===selected?'pi-current':''}"><strong>${esc(r.full_name)}</strong><small>${new Date(r.updated_at).toLocaleDateString('pt-BR')}</small></button>`).join('')||'<p>Nenhum atendimento ainda.</p>';}
 function bindVisits(){host.querySelectorAll('[data-visit]').forEach(b=>b.onclick=()=>{if(!savingVisit)void open(b.dataset.visit);});}
 function draw(){if(!active())return;const name=data.full_name||'Nova avaliação';const linked=students().find(s=>s.user_id===linkedStudent);host.innerHTML=`<div class="pi-panel"><header class="pi-head"><div class="pi-brand"><img src="./coach-a-neon.svg" alt="Marca Evolução Corporal"><div><h1>Evolução Corporal</h1><p>Atendimento presencial · Avaliação inicial</p></div></div><button type="button" id="pi-back">Voltar ao aplicativo</button></header><div class="pi-layout"><aside class="pi-aside"><button id="pi-new" type="button">+ Novo atendimento</button><button id="pi-go-bodyscan" type="button" aria-pressed="false">Somente BodyScan 360</button><button id="pi-go-adipometry" type="button">Ir para Adipometria</button><h3>Atendimentos registrados</h3><div class="pi-list">${listHtml()}</div></aside><main class="pi-main"><button type="button" id="pi-return-intake" hidden>Voltar ao atendimento</button><div class="pi-intro"><h2>${esc(name)}</h2><p>Preencha junto ao aluno. Salve a ficha antes de anexar exames ou imagens.</p></div><form id="pi-form"><div class="pi-sections"><details open><summary>Vincular aluno do aplicativo</summary><div class="pi-fields"><label class="pi-field"><span>Aluno cadastrado (selecione para compartilhar a adipometria)</span><select name="__student"><option value="">Sem vínculo</option>${students().map(s=>`<option value="${esc(s.user_id)}" ${s.user_id===linkedStudent?"selected":""}>${esc(s.full_name||"Aluno")}</option>`).join("")}${linkedStudent&&!linked?`<option value="${esc(linkedStudent)}" selected>Aluno vinculado não disponível na lista ativa</option>`:""}</select></label><p id="pi-link-info" role="status">Escolha o aluno para preencher os dados do cadastro e abrir o mapa corporal.</p><button type="button" id="pi-open-map">Abrir mapa de adipometria</button><p>Confira os dados e o consentimento antes de salvar. O peso anterior é apenas referência.</p></div></details>${intakeSections.map((section,i)=>`<details ${i===0?'open':''}><summary>${esc(section.title)}</summary><div class="pi-fields">${section.fields.map(field).join('')}</div></details>`).join('')}<details open><summary>Observações do atendimento</summary><label class="pi-field"><span>Impressões, orientações e próximos passos</span><textarea name="__notes" rows="5">${esc(notes)}</textarea></label><label class="pi-check"><input type="checkbox" name="__consent" ${consent?'checked':''}>O aluno foi informado sobre a finalidade do registro e autorizou o tratamento das informações e anexos.</label></details></div><div class="pi-actions"><button type="submit" id="pi-save">Salvar atendimento</button><span id="pi-status" role="status"></span></div></form><section id="pi-adipometry"><h3>Adipometria • Dobras cutâneas</h3><p id="pi-adipometry-note">Selecione um aluno cadastrado para abrir o mapa.</p><div id="pi-adipometry-host"></div></section><section id="pi-bodyscan" aria-label="Bioimpedância BodyScan 360"></section><section class="pi-uploads"><h3>Exames e imagens</h3><p>Arquivos privados: PDF, JPG, PNG ou WebP, até 15 MB por arquivo.</p><form id="pi-upload"><input type="file" name="file" accept=".pdf,image/jpeg,image/png,image/webp" required ${selected?'':'disabled'}><input name="label" placeholder="Descrição do arquivo (opcional)" maxlength="120"><button ${selected?'':'disabled'}>Anexar arquivo</button></form><div class="pi-attachments">${attachments.map(a=>`<div><span>${esc(a.file_name)}</span><button type="button" data-open="${a.id}">Abrir</button><button type="button" data-remove="${a.id}">Excluir</button></div>`).join('')}</div></section></main></div></div>`;
 drawBodyScan();
 const form=host.querySelector('#pi-form'),link=form.elements.__student;
 draftTarget=linkedStudent;
 host.querySelector('#pi-back').onclick=()=>{if(!savingVisit)exit();};
 const onlyBodyScan=enabled=>{
  host.querySelector('.pi-main').classList.toggle('pi-bodyscan-only',enabled);
  host.querySelector('#pi-return-intake').hidden=!enabled;
  host.querySelector('#pi-go-bodyscan').setAttribute('aria-pressed',String(enabled));
 };
 host.querySelector('#pi-go-bodyscan').onclick=()=>{onlyBodyScan(true);host.querySelector('#pi-return-intake').scrollIntoView({block:'start',behavior:'smooth'});};
 host.querySelector('#pi-return-intake').onclick=()=>{onlyBodyScan(false);host.querySelector('.pi-intro').scrollIntoView({block:'start',behavior:'smooth'});};
 const goMap=()=>{onlyBodyScan(false);if(!link.value){link.focus();notify('Selecione um aluno cadastrado primeiro.',true);return;}host.querySelector('#pi-adipometry').scrollIntoView({block:'start',behavior:'smooth'});};
 host.querySelector('#pi-go-adipometry').onclick=goMap;host.querySelector('#pi-open-map').onclick=goMap;
 host.querySelector('#pi-new').onclick=()=>{if(savingVisit)return;++openRequest;++referenceRequest;selected=null;linkedStudent=null;draftTarget=null;data={};notes='';consent=false;attachments=[];draw();};
 bindVisits();form.onsubmit=save;
 link.onchange=()=>{
  if(savingVisit){link.value=linkedStudent||'';return;}
  const id=link.value||null;
  // A saved, already-linked encounter belongs to that person; don't move clinical notes to another student.
  if(selected&&linkedStudent&&id!==linkedStudent){link.value=linkedStudent;notify('Para avaliar outro aluno, abra Novo atendimento. O vínculo já salvo foi preservado.',true);return;}
  if(draftTarget&&id&&draftTarget!==id){
   for(const f of form.elements){if(f.name&&f.name!=='__student'){if(f.type==='checkbox')f.checked=false;else f.value='';}}
   notify('Novo aluno selecionado. Os dados do formulário anterior foram limpos para não misturar fichas.');
  }
  if(id)draftTarget=id;
  void prepareStudent({replaceProfile:!selected||!linkedStudent});drawBodyScan();
 };
 host.querySelector('#pi-upload').onsubmit=upload;host.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openAttachment(b.dataset.open));host.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>removeAttachment(b.dataset.remove));
 if(link.value)void prepareStudent({replaceProfile:false});else host.querySelector('#pi-open-map').disabled=true;
 }
 function linkNote(){
  const form=host.querySelector('#pi-form'),id=form?.elements.__student.value;
  host.querySelector('#pi-adipometry-note').textContent=id?(selected&&linkedStudent===id?'Aluno vinculado. As avaliações salvas ficam no histórico da ficha.':'Você já pode medir e calcular. Ao tocar em OK, o atendimento será salvo junto com a avaliação, desde que o consentimento esteja marcado.'):'Selecione um aluno cadastrado para abrir o mapa.';
 }
 async function prepareStudent({replaceProfile=false}={}){
  const form=host.querySelector('#pi-form'),id=form.elements.__student.value,request=++referenceRequest;
  const student=students().find(s=>s.user_id===id&&s.is_active!==false);
  const status=host.querySelector('#pi-link-info'),target=host.querySelector('#pi-adipometry-host');
  target.replaceChildren();linkNote();
  if(!student){status.textContent='Escolha o aluno para preencher os dados do cadastro e abrir o mapa corporal.';host.querySelector('#pi-open-map').disabled=true;return;}
  host.querySelector('#pi-open-map').disabled=false;
  for(const k of ['full_name','age','height_cm','gender','goal']){
   const f=form.elements[k],v=student[k];
   if(f&&v!==null&&v!==undefined&&v!==''&&(replaceProfile||!f.value))f.value=String(v);
  }
  // Mount the actual map as soon as a specific student is chosen, not after saving.
  const box=document.createElement('div');target.append(box);
  const intact=()=>active()&&box.isConnected&&request===referenceRequest&&form.elements.__student.value===id;
  const defaults={age:form.elements.age.value,gender:form.elements.gender.value,weight:form.elements.weight.value};
  mountAdipometry(box,{db,student,editable:true,defaults,notify,active:intact,onReferenceGender:(value)=>{
   if(intact()){form.elements.gender.value=value;defaults.gender=value;}
  },beforeSave:async payload=>{
   if(!intact())throw Error('Selecione novamente o aluno.');
   if(!form.elements.__consent.checked){form.elements.__consent.closest('details').open=true;form.elements.__consent.scrollIntoView({block:'center'});throw Error('Marque o consentimento do atendimento antes de salvar as dobras.');}
   if(!selected||linkedStudent!==id){form.elements.weight.value=String(payload.assessment_weight);form.elements.age.value=String(payload.assessment_age);form.elements.gender.value=payload.assessment_gender;await persistVisit(form);}
  }});
  const summary=extra=>{status.textContent=[student.full_name,form.elements.age.value?form.elements.age.value+' anos':'',form.elements.height_cm.value?form.elements.height_cm.value+' cm':'',form.elements.weight.value?form.elements.weight.value+' kg':'',extra].filter(Boolean).join(' · ');};
  summary('Buscando peso registrado…');
  const weightAtStart=form.elements.weight.value;
  const adWeight=()=>box.querySelector('[name=assessment_weight]');
  const baseWeight=adWeight()?.value||'';
  // Keep the map's reference fields in step with edits to the attendance form;
  // don't overwrite a separate value already entered directly in the map.
  const syncReference=e=>{
   if(!intact()||!['age','gender','weight'].includes(e.target.name))return;
   const key=e.target.name,old=String(defaults[key]??''),value=e.target.value;
   defaults[key]=value;
   const input=box.querySelector('[name=assessment_'+(key==='gender'?'gender':key)+']');
   if(input&&(key==='gender'||!input.value||input.value===old)){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}
   summary('Confira os dados antes de medir.');
  };
  form.oninput=syncReference;form.onchange=syncReference;

  // Read only the chosen student's measurements under the existing coach RLS.
  const {ref,incomplete}=await readReferenceWeight(db,id);
  if(!intact())return;
  if(ref&&!weightAtStart&&form.elements.weight.value===''){
   form.elements.weight.value=String(ref.weight);
   defaults.weight=String(ref.weight);
   const input=adWeight();if(input&&!baseWeight&&!input.value){input.value=String(ref.weight);input.dispatchEvent(new Event('input',{bubbles:true}));}
   form.elements.weight.closest('details').open=true;
   summary('Último peso: '+ref.source+' em '+ref.date.split('-').reverse().join('/')+'. Confira antes de medir.');
  }else if(form.elements.weight.value)summary('Peso de referência no formulário; confirme ou atualize.');
  else summary(incomplete?'Não foi possível consultar todo o histórico. Informe o peso atual.':'Nenhum peso disponível para preenchimento. Informe o peso atual.');
 }
 async function refresh(){const {data:r,error}=await db.from('coach_intake_visits').select('*').eq('coach_id',coach).order('updated_at',{ascending:false}).limit(200);if(error)throw error;rows=r||[];}
 async function open(id){const r=rows.find(x=>x.id===id);if(!r)return;const request=++openRequest;++referenceRequest;selected=id;linkedStudent=r.linked_student_id||null;data={...(r.details||{})};data.full_name=r.full_name;data.phone=r.phone||data.phone||'';notes=r.notes||'';consent=!!r.consent_recorded;const a=await db.from('coach_intake_attachments').select('*').eq('visit_id',id).order('created_at',{ascending:false});if(request!==openRequest||!active())return;attachments=a.data||[];if(a.error)notify(a.error.message,true);draw();}
 async function persistVisit(form){
  if(!active()||savingVisit)throw Error('Aguarde a gravação do atendimento.');
  if(!form.reportValidity())throw Error('Confira os campos obrigatórios do atendimento.');
  const fd=new FormData(form),details={};for(const [k,v] of fd.entries())if(!k.startsWith('__'))details[k]=String(v).trim();
  const full_name=(details.full_name||'').trim();if(full_name.length<2)throw Error('Informe o nome completo.');
  if(!fd.has('__consent'))throw Error('Registre o consentimento antes de salvar dados pessoais e de saúde.');
  const chosen=String(fd.get('__student')||'')||null;
  if(chosen&&!students().some(s=>s.user_id===chosen&&s.is_active!==false))throw Error('Selecione um aluno válido.');
  if(selected&&linkedStudent&&chosen!==linkedStudent)throw Error('Abra Novo atendimento para outro aluno.');
  const payload={coach_id:coach,full_name,phone:details.phone||'',details,linked_student_id:chosen,notes:String(fd.get('__notes')||''),consent_recorded:true,updated_at:new Date().toISOString()};
  const current=selected,button=host.querySelector('#pi-save'),link=form.elements.__student;
  savingVisit=true;button.disabled=true;link.disabled=true;
  try{
   const res=current?await db.from('coach_intake_visits').update(payload).eq('id',current).eq('coach_id',coach).select('id').single():await db.from('coach_intake_visits').insert(payload).select('id').single();
   if(res.error||!res.data?.id)throw res.error||Error('O registro não foi confirmado.');
   if(!active()||!form.isConnected)throw Error('Atendimento salvo, mas a tela foi fechada.');
   selected=res.data.id;linkedStudent=chosen;draftTarget=chosen;data=details;notes=payload.notes;consent=true;
   // Preserve the map and entered folds instead of destroying them in a redraw.
   host.querySelector('.pi-intro h2').textContent=full_name;
   host.querySelector('#pi-status').textContent='Atendimento salvo.';
   host.querySelectorAll('#pi-upload input,#pi-upload button').forEach(x=>x.disabled=false);
   linkNote();
   try{await refresh();if(active()&&form.isConnected){host.querySelector('.pi-list').innerHTML=listHtml();bindVisits();}}catch(err){if(active())notify('Atendimento salvo. Não foi possível atualizar a lista.',true);}
   return selected;
  }finally{savingVisit=false;if(button.isConnected)button.disabled=false;if(link.isConnected)link.disabled=false;}
 }
 async function save(e){e.preventDefault();try{await persistVisit(e.currentTarget);notify('Atendimento salvo com segurança.');}catch(err){notify('Erro ao salvar: '+err.message,true);}}
 async function upload(e){e.preventDefault();if(!selected||!active())return;const form=e.currentTarget,fd=new FormData(form),file=fd.get('file');const types=['application/pdf','image/jpeg','image/png','image/webp'];if(!file||!types.includes(file.type)||file.size>15*1024*1024){notify('Selecione PDF ou imagem de até 15 MB.',true);return;}const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];const path=coach+'/'+selected+'/'+crypto.randomUUID()+'.'+ext;const button=form.querySelector('button');button.disabled=true;try{const up=await db.storage.from('coach-presential-intake').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;const label=String(fd.get('label')||'').trim();const saved=await db.from('coach_intake_attachments').insert({visit_id:selected,coach_id:coach,file_name:label?label+' — '+file.name:file.name,storage_path:path,content_type:file.type});if(saved.error){await db.storage.from('coach-presential-intake').remove([path]);throw saved.error;}await open(selected);notify('Arquivo anexado.');}catch(err){notify('Erro no anexo: '+err.message,true);button.disabled=false;}}
 async function openAttachment(id){const a=attachments.find(x=>x.id===id);if(!a)return;const r=await db.storage.from('coach-presential-intake').createSignedUrl(a.storage_path,120);if(r.error){notify(r.error.message,true);return;}window.open(r.data.signedUrl,'_blank','noopener,noreferrer');}
 async function removeAttachment(id){const a=attachments.find(x=>x.id===id);if(!a||!confirm('Excluir permanentemente este anexo?'))return;const r=await db.from('coach_intake_attachments').delete().eq('id',id).eq('coach_id',coach);if(r.error){notify(r.error.message,true);return;}await db.storage.from('coach-presential-intake').remove([a.storage_path]);await open(selected);notify('Anexo excluído.');}
 async function mount(el){const nextCoach=authorized();if(coach!==nextCoach){++openRequest;++referenceRequest;draftTarget=null;selected=null;linkedStudent=null;data={};notes='';consent=false;attachments=[];}host=el;coach=nextCoach;if(!coach)return;host.innerHTML='<div class="pi-panel"><p>Carregando atendimentos...</p></div>';try{await refresh();if(active())draw();}catch(e){host.innerHTML='<div class="pi-panel">Não foi possível carregar: '+esc(e.message)+'</div>';}}
 return {mount};
}

