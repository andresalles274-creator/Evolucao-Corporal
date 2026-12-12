export const normalizeName=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function youtubeId(value){
 try{const u=new URL(String(value).trim());if(u.protocol!=='https:')return '';const h=u.hostname.toLowerCase(),p=u.pathname.split('/').filter(Boolean);const id=h==='youtu.be'?p[0]:['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(h)?(u.pathname==='/watch'?u.searchParams.get('v'):['shorts','embed','live'].includes(p[0])?p[1]:''):'';return /^[A-Za-z0-9_-]{11}$/.test(id||'')?id:'';}catch{return '';}
}
export function vimeoEmbed(value){
 try{const u=new URL(String(value).trim());if(u.protocol!=='https:')return '';const h=u.hostname.toLowerCase(),p=u.pathname.split('/').filter(Boolean);let id='',hash='';
 if(h==='vimeo.com'||h==='www.vimeo.com'){id=p[0];hash=p[1]||u.searchParams.get('h')||'';}
 else if(h==='player.vimeo.com'&&p[0]==='video'){id=p[1];hash=u.searchParams.get('h')||'';}
 if(!/^\d{5,15}$/.test(id||'')||(hash&&!/^[a-zA-Z0-9]{6,64}$/.test(hash)))return '';
 return 'https://player.vimeo.com/video/'+id+(hash?'?h='+encodeURIComponent(hash):'');
 }catch{return '';}
}
export function videoSource(value){
 const v=vimeoEmbed(value);if(v)return {provider:'Vimeo',url:v};
 const id=youtubeId(value);return id?{provider:'YouTube',url:'https://www.youtube.com/embed/'+id}:null;
}
const slots=[['vimeo_url','Vimeo preferencial (sem anúncios da plataforma)'],['video_url','Vídeo geral / alternativa'],['male_video_url','Masculino (opcional)'],['female_video_url','Feminino (opcional)']];
export function createMediaLibrary({db,authorized,esc,notify,onSaved,exit}){
 let root=null,rows=[],selected=null,query='',group='',onlyPending=false,busy=false,generation=0;
 function status(s){const el=root?.querySelector('[data-status]');if(el)el.textContent=s;}
 const hasVideo=e=>slots.some(([key])=>videoSource(e[key]));
 const frame=(url,name)=>{const v=videoSource(url);if(!v)return '<small>Sem link de vídeo cadastrado.</small>';const src=v.url+(v.url.includes('?')?'&':'?')+(v.provider==='Vimeo'?'autoplay=0':'playsinline=1&rel=0');return '<iframe loading="lazy" title="'+esc(name)+'" style="width:100%;min-height:200px;aspect-ratio:16/9;border:0" src="'+esc(src)+'" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';};
 async function mount(container){
  const stamp=++generation;root=container;selected=null;query='';group='';onlyPending=false;
  if(!authorized())return;
  root.innerHTML='<p role="status">Carregando biblioteca de vídeos…</p>';
  try{const all=[];for(let start=0;;start+=500){const r=await db.from('exercise_library').select('*').order('name').order('id').range(start,start+499);if(r.error)throw r.error;all.push(...r.data);if(r.data.length<500)break;}
  if(stamp!==generation||!root?.isConnected||!authorized())return;rows=all;draw();
  }catch(e){if(stamp!==generation||!root?.isConnected)return;root.innerHTML='<div class="card"><p role="alert">'+esc(e.message||'Falha na conexão.')+'</p><button data-retry class="btn btn-primary">Tentar novamente</button><button data-exit class="btn btn-ghost">Voltar</button></div>';root.querySelector('[data-retry]').onclick=()=>mount(container);root.querySelector('[data-exit]').onclick=exit;}
 }
 function draw(){
  root.innerHTML='<section class="media-library"><button class="btn btn-ghost" data-exit>Voltar ao painel</button><button class="btn btn-ghost" data-refresh>Atualizar biblioteca</button><h1>Biblioteca de vídeos · Vimeo e YouTube</h1><p class="sub">Priorize vídeos de pessoas reais no Vimeo. O YouTube pode exibir anúncios; use apenas como alternativa. A reprodução acontece dentro das fichas de todos os alunos que usam o exercício.</p><div class="card"><div class="media-filters"><label>Pesquisar<input type="search" data-search value="'+esc(query)+'"></label><label>Grupo muscular<select data-group><option value="">Todos</option>'+[...new Set(rows.map(e=>e.muscle_group).filter(Boolean))].sort().map(g=>'<option value="'+esc(g)+'" '+(g===group?'selected':'')+'>'+esc(g)+'</option>').join('')+'</select></label><label><input type="checkbox" data-pending '+(onlyPending?'checked':'')+'> Somente sem Vimeo</label></div><p data-count class="sub"></p><div data-results class="media-results"></div></div><div data-editor></div><p role="status" data-status aria-live="polite"></p></section>';
  root.querySelector('[data-exit]').onclick=()=>{if(!busy)exit();};
  root.querySelector('[data-refresh]').onclick=()=>{if(!busy)mount(root);};
  root.querySelector('[data-search]').oninput=e=>{query=e.target.value;list();};
  root.querySelector('[data-group]').onchange=e=>{group=e.target.value;list();};
  root.querySelector('[data-pending]').onchange=e=>{onlyPending=e.target.checked;list();};
  list();editor();
 }
 function list(){
  const filtered=rows.filter(e=>(!group||e.muscle_group===group)&&(!onlyPending||!vimeoEmbed(e.vimeo_url))&&normalizeName(e.name+' '+(e.alternate_name||'')).includes(normalizeName(query)));
  root.querySelector('[data-count]').textContent=filtered.length+' exercícios · '+rows.filter(e=>vimeoEmbed(e.vimeo_url)).length+' com Vimeo de '+rows.length;
  root.querySelector('[data-results]').innerHTML=filtered.map(e=>'<div class="media-result"><span><strong>'+esc(e.name)+'</strong><small>'+esc(e.muscle_group||'')+' · '+(vimeoEmbed(e.vimeo_url)?'Vimeo prioritário':hasVideo(e)?'YouTube (pode ter anúncios)':'Pendente')+'</small></span><button type="button" class="btn btn-ghost" data-open="'+esc(e.id)+'">Editar link</button></div>').join('')||'<p>Nenhum exercício encontrado.</p>';
  root.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{if(busy)return;selected=rows.find(e=>e.id===b.dataset.open);editor();root.querySelector('[data-editor]').scrollIntoView({behavior:'smooth',block:'start'});});
 }
 function editor(){
  const host=root.querySelector('[data-editor]');
  if(!selected){host.innerHTML='<p class="sub">Selecione um exercício para editar o vídeo.</p>';return;}
  const ex=selected;
  host.innerHTML='<form class="card media-editor"><h2>'+esc(ex.name)+'</h2>'+slots.map(([key,label])=>'<section class="media-slot"><label>'+label+'<input name="'+key+'" type="url" placeholder="https://vimeo.com/... ou YouTube" value="'+esc(videoSource(ex[key])?ex[key]:'')+'"></label><div data-preview="'+key+'">'+frame(ex[key],ex.name+' — '+label)+'</div></section>').join('')+'<button class="btn btn-primary" type="submit">Salvar links</button><p data-edit-status role="status"></p></form>';
  const form=host.querySelector('form'),msg=form.querySelector('[data-edit-status]');
  slots.forEach(([k,label])=>form.elements[k].onchange=()=>{form.querySelector('[data-preview="'+k+'"]').innerHTML=frame(form.elements[k].value,ex.name+' — '+label);});
  form.onsubmit=async ev=>{ev.preventDefault();if(busy||!authorized())return;const patch={thumbnail_url:null,male_image_url:null,female_image_url:null,updated_at:new Date().toISOString()};for(const [k] of slots){const v=form.elements[k].value.trim();if(v&&!(k==='vimeo_url'?vimeoEmbed(v):videoSource(v))){msg.textContent='Use um link válido do Vimeo ou YouTube; o campo preferencial aceita somente Vimeo.';return;}patch[k]=v||null;}
   if(!slots.some(([k])=>patch[k])){msg.textContent='Informe pelo menos um link.';return;}
   busy=true;form.querySelectorAll('input,button').forEach(b=>b.disabled=true);msg.textContent='Salvando…';
   try{const r=await db.from('exercise_library').update(patch).eq('id',ex.id).eq('updated_at',ex.updated_at).select('*').maybeSingle();if(r.error||!r.data)throw Error(r.error?.message||'O exercício foi atualizado em outra sessão. Atualize a biblioteca.');rows=rows.map(e=>e.id===ex.id?r.data:e);selected=r.data;onSaved([r.data]);notify('Link atualizado para todos os alunos.');list();msg.textContent='Links salvos.';}catch(e){msg.textContent=e.message||'Falha ao salvar.';}finally{busy=false;form.querySelectorAll('input,button').forEach(b=>b.disabled=false);}
  };
 }
 return {mount,dispose(){if(busy)return;generation++;root=null;}};
}
