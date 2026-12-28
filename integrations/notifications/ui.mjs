const NOTICE_CSS="/* Scoped UI. Loaded by the notification module itself, including offline. */\n.ec-notice-trigger{font-size:18px!important;min-width:42px;padding:7px 8px!important;white-space:nowrap}\ndialog.ec-notice-dialog{\n  position:fixed!important;inset:0!important;margin:auto!important;\n  box-sizing:border-box!important;width:calc(100% - 28px)!important;max-width:480px!important;\n  height:auto!important;max-height:calc(100dvh - 36px)!important;\n  padding:0!important;border:1px solid #4e4330!important;border-radius:20px!important;\n  background:#151515!important;color:#f7f7f7!important;\n  box-shadow:0 20px 70px #000b!important;overflow-y:auto!important;overscroll-behavior:contain;\n  text-align:left!important;line-height:1.45!important;\n}\ndialog.ec-notice-dialog::backdrop{background:rgba(0,0,0,.75)!important}\n.ec-notice-dialog *, .ec-notice-dialog *::before,.ec-notice-dialog *::after{box-sizing:border-box}\n.ec-notice-dialog .ec-notice-box{display:flex!important;flex-direction:column!important;gap:18px!important;padding:20px!important;min-width:0!important}\n.ec-notice-dialog .ec-notice-heading{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;flex-direction:row!important;padding:0 0 16px!important;border-bottom:1px solid #39342c!important}\n.ec-notice-dialog .ec-notice-heading h2{color:#ffcf32!important;font-size:21px!important;line-height:1.25!important;margin:0!important;font-weight:750!important}\n.ec-notice-dialog .ec-notice-close{all:unset;display:grid!important;place-items:center!important;flex:none!important;width:36px!important;height:36px!important;border:1px solid #4b4435!important;border-radius:10px!important;background:#222!important;color:#eee!important;font:26px/1 sans-serif!important;cursor:pointer!important}\n.ec-notice-dialog h3,.ec-notice-dialog p{margin:0!important}\n.ec-notice-dialog .ec-notice-tabs{display:grid!important;grid-template-columns:1fr 1fr!important;gap:4px!important;border:1px solid #3b3933!important;border-radius:12px!important;padding:4px!important;background:#101010!important}\n.ec-notice-dialog .ec-notice-tab{all:unset;display:grid!important;place-items:center!important;min-height:42px!important;text-align:center!important;border-radius:8px!important;font-family:inherit!important;font-size:14px!important;line-height:1.3!important;font-weight:600!important;color:#b8b8b8!important;cursor:pointer!important}\n.ec-notice-dialog .ec-notice-tab[aria-selected=\"true\"]{background:#ffcb2d!important;color:#171307!important;font-weight:750!important}\n.ec-notice-dialog .ec-notice-form,.ec-notice-dialog .ec-notice-list,.ec-notice-dialog .ec-notice-item,.ec-notice-dialog .ec-notice-history,.ec-notice-dialog .ec-notice-field{display:flex!important;flex-direction:column!important;gap:8px!important;min-width:0!important;margin:0!important}\n.ec-notice-dialog .ec-notice-form{gap:16px!important;width:100%!important}\n.ec-notice-dialog .ec-notice-field{width:100%!important;color:#f2f2f2!important;font-size:14px!important;font-weight:650!important;line-height:1.3!important}\n.ec-notice-dialog .ec-notice-field :is(input,select,textarea){display:block!important;width:100%!important;min-width:0!important;max-width:100%!important;min-height:47px!important;background:#222!important;color:#fff!important;border:1px solid #534c40!important;border-radius:10px!important;padding:12px!important;margin:0!important;font-family:inherit!important;font-size:16px!important;font-weight:400!important;line-height:1.4!important;box-shadow:none!important}\n.ec-notice-dialog .ec-notice-field textarea{min-height:120px!important;resize:vertical!important}\n.ec-notice-dialog .ec-notice-field :is(input,textarea)::placeholder{color:#999!important;opacity:1}\n.ec-notice-dialog .ec-notice-field :is(input,select,textarea):focus{outline:2px solid #ffcb2d!important;outline-offset:1px!important}\n.ec-notice-dialog .ec-push-preview{display:flex!important;align-items:flex-start!important;flex-direction:row!important;gap:12px!important;padding:14px!important;margin:0!important;background:#211e15!important;border:1px solid #594b24!important;border-radius:12px!important;color:#f4f4f4!important;cursor:pointer!important}\n.ec-notice-dialog .ec-push-preview input[type=\"checkbox\"]{appearance:auto!important;display:block!important;flex:0 0 22px!important;width:22px!important;height:22px!important;min-width:22px!important;padding:0!important;margin:2px 0 0!important;accent-color:#ffcb2d!important}\n.ec-notice-dialog .ec-push-preview span{display:flex!important;flex-direction:column!important;gap:4px!important;min-width:0!important;font-size:14px!important;font-weight:650!important}\n.ec-notice-dialog small{font-size:12px!important;line-height:1.5!important;color:#bfbfbf!important;font-weight:400!important}\n.ec-notice-dialog .ec-notice-button{display:flex!important;align-items:center!important;justify-content:center!important;width:100%!important;min-height:48px!important;white-space:normal!important;padding:12px 15px!important;border:1px solid #4b4435!important;border-radius:12px!important;background:#222!important;color:#f7f7f7!important;font:650 15px/1.25 sans-serif!important;cursor:pointer}\n.ec-notice-dialog .ec-notice-button.ec-primary{background:linear-gradient(105deg,#ffdb56,#f4b900)!important;color:#171307!important;border:0!important;font-weight:750!important}\n.ec-notice-dialog .ec-notice-button:disabled{opacity:.55!important;cursor:default}\n.ec-notice-dialog .ec-notice-status:not(:empty){padding:12px!important;border-radius:10px!important;background:#251f10!important;color:#ffcf32!important;font-size:14px!important}\n.ec-notice-dialog .ec-notice-status:empty{display:none!important}\n.ec-notice-dialog .ec-notice-list,.ec-notice-dialog .ec-notice-history{gap:12px!important}\n.ec-notice-dialog .ec-notice-item{padding:14px!important;border:1px solid #3c3830!important;border-radius:12px!important;background:#202020!important}\n.ec-notice-dialog .ec-notice-body{white-space:pre-wrap!important;overflow-wrap:anywhere!important;line-height:1.5!important}\n.ec-notice-dialog .ec-notice-empty{padding:20px!important;background:#202020!important;border:1px dashed #494338!important;border-radius:12px!important;text-align:center!important;color:#bbb!important;font-size:14px!important}\n.ec-notice-dialog [hidden]{display:none!important}\n.ec-phone-push-banner{padding:10px 14px;display:flex;flex-direction:column;gap:6px;text-align:center;background:#19170e;border-bottom:1px solid #5e511f}\n.ec-phone-push-banner small{color:#d7d7d7}\n[data-phone-push-banner][hidden],[data-phone-push-off][hidden],[data-phone-push][hidden]{display:none!important}\n@media(max-width:360px){dialog.ec-notice-dialog{width:calc(100% - 16px)!important}.ec-notice-dialog .ec-notice-box{padding:16px!important}}\n";
function ensureNoticeStyles(){if(document.getElementById("ec-notice-styles-v3"))return;const style=document.createElement("style");style.id="ec-notice-styles-v3";style.textContent=NOTICE_CSS;document.head.append(style);}
export function createNotifications({db,account,students,notify}) {
 ensureNoticeStyles();
 let identity='',rows=[],dialog=null,mode='',popupId=null,pending=false,generation=0;
 let dismissed=new Set(),lastPoll=0;
 const el=(tag,txt='',cls='')=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;};
 const button=(txt,fn,primary=false)=>{const b=el('button',txt,'ec-notice-button '+(primary?'ec-primary':''));b.type='button';b.onclick=fn;return b;};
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
  const headingTitle=el('h2',title);headingTitle.id='ec-notice-title';
  const dismiss=button('×',()=>close());dismiss.className='ec-notice-close';dismiss.setAttribute('aria-label','Fechar avisos');
  heading.append(headingTitle,dismiss);d.setAttribute('aria-labelledby',headingTitle.id);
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
  const tabs=el('div','','ec-notice-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Avisos do coach');
  const sendTab=el('button','Nova mensagem','ec-notice-tab'),historyTab=el('button','Histórico','ec-notice-tab');
  for(const t of [sendTab,historyTab]){t.type='button';t.setAttribute('role','tab');}
  sendTab.id='ec-notice-send-tab';historyTab.id='ec-notice-history-tab';
  tabs.append(sendTab,historyTab);box.append(tabs);
  const f=el('form','','ec-notice-form'),select=el('select');
  f.id='ec-notice-send-panel';f.setAttribute('role','tabpanel');f.setAttribute('aria-labelledby',sendTab.id);sendTab.setAttribute('aria-controls',f.id);
  const add=(v,t)=>{const o=el('option',t);o.value=v;select.append(o);};
  add('','Selecione o destinatário');add('all','Todos os alunos ativos');
  for(const s of students())add(s.user_id,s.full_name||'Aluno');
  if(target)select.value=target;
  select.required=true;
  const title=el('input');title.required=true;title.maxLength=100;title.placeholder='Ex.: Atualização do treino';
  const body=el('textarea');body.rows=5;body.required=true;body.maxLength=2000;body.placeholder='Escreva a mensagem…';
  function field(label,input){const l=el('label','','ec-notice-field');l.append(el('span',label),input);f.append(l);}
  field('Destinatário',select);field('Título',title);field('Mensagem',body);
  const preview=el('input');preview.type='checkbox';const previewLabel=el('label','','ec-push-preview'),previewText=el('span','Mostrar prévia no celular');previewText.append(el('small','Exibe o título e um trecho, inclusive na tela bloqueada. Desmarque para manter a mensagem privada.'));previewLabel.append(preview,previewText);f.append(previewLabel);
  const submit=el('button','Enviar aviso','ec-notice-button ec-primary');submit.type='submit';f.append(submit);
  const status=el('p','','ec-notice-status');status.setAttribute('role','status');f.append(status);
  const historyPanel=el('section','','ec-notice-history');historyPanel.id='ec-notice-history-panel';historyPanel.setAttribute('role','tabpanel');historyPanel.setAttribute('aria-labelledby',historyTab.id);historyTab.setAttribute('aria-controls',historyPanel.id);
  const history=el('div','','ec-notice-list');historyPanel.append(history,button('Atualizar histórico',()=>reload()));box.append(f,historyPanel);
  function selectTab(showHistory){f.hidden=showHistory;historyPanel.hidden=!showHistory;sendTab.setAttribute('aria-selected',String(!showHistory));historyTab.setAttribute('aria-selected',String(showHistory));if(showHistory)reload();}
  sendTab.onclick=()=>selectTab(false);historyTab.onclick=()=>selectTab(true);selectTab(false);
  let batch=null,fingerprint='';
  async function reload(){
   if(!history.isConnected)return;
   try{const result=await rpc('ec_sent_history');if(!history.isConnected)return;history.replaceChildren();
    if(!result.length)history.append(el('p','Nenhuma mensagem enviada.','ec-notice-empty'));
    for(const h of result){const row=el('article','','ec-notice-item');row.append(el('strong',h.title),el('small',date(h.created_at)+' · '+h.read_count+'/'+h.total+' leram'));history.append(row);}
   }catch{if(history.isConnected)history.textContent='Histórico indisponível. Tente novamente.';}
  }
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
    if(total){title.value='';body.value='';batch=null;fingerprint='';preview.checked=false;}if(!historyPanel.hidden)reload();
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
