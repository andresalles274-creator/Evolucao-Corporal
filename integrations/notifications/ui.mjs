export function createNotifications({db,account,students,notify}) {
 let identity='',rows=[],dialog=null,mode='',popupId=null,pending=false,generation=0;
 let dismissed=new Set(),lastPoll=0;
 const el=(tag,txt='',cls='')=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;};
 const button=(txt,fn,primary=false)=>{const b=el('button',txt,'btn '+(primary?'btn-primary':'btn-ghost'));b.type='button';b.onclick=fn;return b;};
 const date=v=>new Date(v).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
 async function rpc(name,params){const r=await db.rpc(name,params);if(r.error)throw r.error;return r.data;}
 function close(){if(dialog){dialog.close();dialog.remove();dialog=null;mode='';popupId=null;}}
 function reconcile(){
  const a=account(),key=a?a.id+':'+a.coach:'';
  if(key!==identity){close();identity=key;generation++;rows=[];dismissed.clear();lastPoll=0;pending=false;}
  updateBadge();return a;
 }
 function updateBadge(){
  const count=rows.filter(r=>!r.read_at).length;
  document.querySelectorAll('[data-ec-notice]').forEach(b=>{
   if(b.dataset.ecNotice==='student'){b.textContent=count?'🔔 '+count:'🔔';b.setAttribute('aria-label','Avisos'+(count?' — '+count+' não lidos':''));}
  });
 }
 function open(title,kind){
  close();mode=kind;
  const d=el('dialog','','ec-notice-dialog');
  const box=el('div','','ec-notice-box'),heading=el('div','','ec-notice-heading');
  heading.append(el('h2',title),button('×',()=>close()));
  heading.lastChild.setAttribute('aria-label','Fechar avisos');
  box.append(heading);d.append(box);
  d.addEventListener('cancel',e=>{e.preventDefault();close();});
  document.body.append(d);dialog=d;d.showModal();return box;
 }
 async function mark(row,b){
  const a=reconcile();if(!a||a.coach)return;
  const token=generation;b.disabled=true;
  try{if(!await rpc('ec_read_notice',{p_id:row.id}))throw Error('Aviso não encontrado');
   if(token!==generation)return;
   row.read_at=new Date().toISOString();rows=rows.map(r=>r.id===row.id?{...r,read_at:row.read_at}:r);updateBadge();
   if(mode==='popup'){close();maybePopup();}
   else if(mode==='inbox')showInbox(false);
  }catch{if(token===generation){b.disabled=false;notify('Não foi possível confirmar a leitura. Tente novamente.',true);}}
 }
 function maybePopup(){
  const a=account();
  if(!a||a.coach||dialog||document.hidden||document.querySelector('dialog[open],.record-overlay,.photo-viewer-overlay'))return;
  const row=rows.find(r=>!r.read_at&&!dismissed.has(r.id));if(!row)return;
  dismissed.add(row.id);
  const box=open(row.kind==='billing'?'Aviso de vencimento':'Mensagem do Coach','popup');popupId=row.id;
  box.append(el('h3',row.title),el('p',row.body,'ec-notice-body'),el('small',date(row.created_at)));
  const b=button('Entendi',()=>mark(row,b),true);b.classList.add('btn-full');box.append(b);
 }
 async function refresh(force=false,show=true){
  const a=reconcile();if(!a||a.coach||pending||(!force&&(document.hidden||Date.now()-lastPoll<20000)))return;
  const token=generation;pending=true;lastPoll=Date.now();
  try{const next=await rpc('ec_list_notices');if(token!==generation||!Array.isArray(next))return;
   rows=next;updateBadge();
   if(mode==='popup'&&!rows.some(r=>!r.read_at&&r.id===popupId))close();
   if(show)maybePopup();
  }catch{if(force&&token===generation)notify('Não foi possível atualizar os avisos.',true);}
  finally{if(token===generation)pending=false;}
 }
 async function showInbox(load=true){
  const a=reconcile();if(!a||a.coach)return;
  const box=open('Meus avisos','inbox');
  const list=el('div','','ec-notice-list');box.append(list);
  if(load){list.append(el('p','Carregando avisos…'));await refresh(true,false);if(!list.isConnected)return;}
  list.replaceChildren();
  if(!rows.length)list.append(el('p','Nenhum aviso disponível.'));
  for(const r of rows){
   const item=el('article','','ec-notice-item');
   item.append(el('small',(r.read_at?'Lido':'Novo')+' · '+date(r.created_at)),el('h3',r.title),el('p',r.body,'ec-notice-body'));
   if(!r.read_at){const b=button('Marcar como lido',()=>mark(r,b));item.append(b);}
   list.append(item);
  }
 }
 async function compose(target=''){
  const a=reconcile();if(!a?.coach)return;
  const token=generation,box=open('Enviar aviso aos alunos','coach');
  const f=el('form','','ec-notice-form'),select=el('select');
  const add=(v,t)=>{const o=el('option',t);o.value=v;select.append(o);};
  add('','Selecione o destinatário');add('all','Todos os alunos ativos');
  for(const s of students())add(s.user_id,s.full_name||'Aluno');
  if(target)select.value=target;
  select.required=true;
  const title=el('input');title.required=true;title.maxLength=100;title.placeholder='Ex.: Atualização do treino';
  const body=el('textarea');body.rows=5;body.required=true;body.maxLength=2000;body.placeholder='Escreva a mensagem…';
  function field(label,input){const l=el('label',label);l.append(input);f.append(l);}
  field('Destinatário',select);field('Título',title);field('Mensagem',body);
  const preview=el('input');preview.type='checkbox';const previewLabel=el('label','Mostrar título e trecho da mensagem na tela do celular (inclusive bloqueada).','ec-push-preview');previewLabel.prepend(preview);f.append(previewLabel);
  f.append(el('small','Deixe desmarcado para mensagens pessoais: o aluno recebe um aviso sem o conteúdo na tela bloqueada.'));
  f.append(el('small','O aluno recebe a notificação no celular se tiver ativado as notificações; o aviso também aparece dentro do aplicativo.'));
  const submit=el('button','Enviar aviso','btn btn-primary btn-full');submit.type='submit';f.append(submit);
  const status=el('p','','ec-notice-status');status.setAttribute('role','status');f.append(status);
  box.append(f,el('h3','Histórico de envios'));
  const history=el('div','','ec-notice-list');box.append(history);
  let batch=null,fingerprint='';
  async function reload(){
   if(!history.isConnected)return;
   try{const result=await rpc('ec_sent_history');if(!history.isConnected)return;history.replaceChildren();
    if(!result.length)history.append(el('p','Nenhuma mensagem enviada.'));
    for(const h of result){const row=el('article','','ec-notice-item');row.append(el('strong',h.title),el('small',date(h.created_at)+' · '+h.read_count+'/'+h.total+' leram'));history.append(row);}
   }catch{if(history.isConnected)history.textContent='Histórico indisponível. Tente novamente.';}
  }
  box.append(button('Atualizar histórico',reload));reload();
  f.onsubmit=async e=>{
   e.preventDefault();if(token!==generation||!account()?.coach)return;
   const t=title.value.trim(),v=body.value.trim(),recipient=select.value;
   if(!t||!v||!recipient)return;
   if(!confirm('Enviar este aviso para '+select.selectedOptions[0].textContent+'?'))return;
   const fp=JSON.stringify([recipient,t,v,preview.checked]);if(fp!==fingerprint){batch=crypto.randomUUID();fingerprint=fp;}
   submit.disabled=true;status.textContent='Enviando…';
   try{const total=await rpc('ec_send_notice_preview',{p_target:recipient==='all'?null:recipient,p_title:t,p_body:v,p_batch:batch,p_preview:preview.checked});
    if(token!==generation||!f.isConnected)return;
    status.textContent=total?'Aviso enviado a '+total+' aluno(s).':'Nenhum aluno ativo disponível para este envio.';
    if(total){title.value='';body.value='';batch=null;fingerprint='';}reload();
   }catch{if(f.isConnected)status.textContent='Não foi possível confirmar o envio. Tente novamente com a mesma mensagem.';}
   finally{if(f.isConnected)submit.disabled=false;}
  };
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-ec-notice]');if(!b)return;
  e.preventDefault();const a=reconcile();if(!a)return;
  if(a.coach){b.closest('dialog')?.close();compose(b.dataset.target||'');}
  else showInbox();
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 window.addEventListener('online',()=>refresh(true));
 setInterval(()=>{refresh();maybePopup();},30000);
 return {sync(){const a=reconcile();if(a&&!a.coach){refresh();maybePopup();}}};
}
