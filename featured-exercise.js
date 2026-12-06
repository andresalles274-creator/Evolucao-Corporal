import {createMediaHold} from "./media-hold.js?v=1.0.0";
import { bindExerciseVideos } from "./exercise-video.js?v=1.0.1";
import {createClient} from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import {SUPABASE_URL,SUPABASE_KEY} from "./config.js";
const db=createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const css=`#featured-exercise{margin:14px auto 18px;max-width:860px;padding:16px;border:1px solid #467d50;border-radius:16px;background:#101a13;color:#f4fff5}#featured-exercise h2{font-size:1.22rem;margin:0 0 8px}#featured-exercise button{background:#78df8b;color:#0b170e;border:0;border-radius:9px;padding:11px 14px;font-weight:750;cursor:pointer}#featured-exercise input,#featured-exercise select{width:100%;box-sizing:border-box;margin:5px 0 10px;padding:11px;border-radius:9px;border:1px solid #42684b;background:#17231a;color:white}#featured-exercise .fe-player{width:100%;max-height:58vh;background:#000;border-radius:12px;margin:8px 0}#featured-exercise small{opacity:.8}#featured-exercise .fe-note{margin:8px 0}#featured-exercise .fe-card{padding:10px;border:1px solid #39543d;border-radius:12px;margin-top:12px}`;
document.head.insertAdjacentHTML("beforeend","<style>"+css+"</style>");
let uid=null,coach=false,gender="",loading=false,loadRevision=0,latestRows=[],mediaMenu=null,uploadBusy=false;
function closeFeaturedMenu(){mediaMenu?.remove();mediaMenu=null;}
const featuredHold=createMediaHold({selector:"[data-featured-hold]",authorized:()=>coach&&uid,onHold:target=>{
 if(uploadBusy||mediaMenu)return;
 const audience=target.dataset.featuredHold;
 if(!sexes.some(([s])=>s===audience))return;
 target.querySelectorAll("video").forEach(v=>v.pause());
 openFeaturedMenu(audience,latestRows.find(r=>r.audience===audience));
}});
featuredHold.mount(document);
const sexes=[["masculino","👨 Masculino"],["feminino","👩 Feminino"]];
const draftMale={title:"Treino de pernas no Smith — variações",description:"Demonstração de agachamentos com diferentes bases, movimento de quadril para glúteos e posteriores e elevação de panturrilhas no Smith. Mantenha a coluna neutra, controle a amplitude e ajuste a carga à sua capacidade."};
const draftFemale={title:"Circuito abdominal feminino — 4 exercícios",description:"Circuito de abdômen: crunch, elevação de pernas, rotação de tronco e prancha com toques nos ombros. Execute com controle, sem forçar a lombar ou o pescoço. Ajuste repetições e descanso ao seu nível."};
async function boot(){const {data:{session}}=await db.auth.getSession();uid=session?.user?.id||null;coach=false;gender="";if(uid){const [c,p]=await Promise.all([db.from("coach_users").select("user_id").eq("user_id",uid).maybeSingle(),db.from("profiles").select("gender,demonstration_preference").eq("user_id",uid).maybeSingle()]);coach=!!c.data;const g=String(p.data?.demonstration_preference||p.data?.gender||"").toLowerCase();gender=/fem|mulher|female/.test(g)?"feminino":/masc|homem|male/.test(g)?"masculino":"";}if(!coach)closeFeaturedMenu();mount();}
db.auth.onAuthStateChange(()=>setTimeout(boot,100));
function mount(){
 const host=document.getElementById("featured-exercise-host");
 if(!host||!uid){if(!uploadBusy)closeFeaturedMenu();return;}
 if(host.querySelector("#featured-exercise"))return;
 const el=document.createElement("section");el.id="featured-exercise";
 el.innerHTML="<h2>🎥 Exercício Extra do Dia</h2><p>Carregando vídeos...</p>";
 host.replaceChildren(el);load();
}
async function load(){const el=document.getElementById("featured-exercise");if(!el||!uid)return;const revision=++loadRevision;loading=true;try{const r=await db.from("featured_exercise_videos").select("*");if(r.error)throw r.error;if(revision!==loadRevision||!el.isConnected)return;const rows=r.data||[];latestRows=rows;const chosen=coach?sexes:sexes.filter(([s])=>s===gender);const visible=chosen.length?chosen:sexes;el.innerHTML='<h2>🎥 Exercício Extra do Dia</h2><p class="fe-note"><small>Variação opcional para conhecer e executar com técnica adequada. Não substitui seu treino prescrito.</small></p>'+visible.map(([s,label])=>{const v=rows.find(x=>x.audience===s);return '<div class="fe-card'+(coach?' coach-media-hold':'')+'"'+(coach?' data-featured-hold="'+s+'" tabindex="0" aria-label="Segure para gerenciar o vídeo '+s+'"':'')+'><strong>'+label+'</strong>'+(v?'<h3>'+esc(v.title)+'</h3>'+(v.description?'<p>'+esc(v.description)+'</p>':'')+'<div class="fe-video" data-audience="'+s+'"></div>':'<p><small>'+ (coach?'Toque e segure aqui para adicionar um vídeo.':'Nenhum vídeo publicado ainda.') +'</small></p>')+'</div>';}).join('');
for(const v of rows){const host=el.querySelector('.fe-video[data-audience="'+v.audience+'"]');if(!host)continue;const signed=await db.storage.from("exercise-featured").createSignedUrl(v.video_path,3600);if(revision!==loadRevision||!el.isConnected)return;if(signed.data?.signedUrl){const video=document.createElement("video");video.className="fe-player";video.controls=true;video.preload="metadata";video.playsInline=true;video.src=signed.data.signedUrl;let expiresAt=Date.now()+3500*1000;video.refreshExerciseSource=async()=>{if(!video.error&&Date.now()<expiresAt)return;const renewed=await db.storage.from("exercise-featured").createSignedUrl(v.video_path,3600);if(!renewed.data?.signedUrl)throw new Error("Vídeo temporariamente indisponível");const position=video.currentTime||0;video.src=renewed.data.signedUrl;expiresAt=Date.now()+3500*1000;video.addEventListener("loadedmetadata",()=>{if(position<video.duration)video.currentTime=position;},{once:true});};video.dataset.exerciseRepeat="";host.appendChild(video);bindExerciseVideos(host);}else host.textContent="Não foi possível abrir o vídeo.";}
}
catch(e){if(revision!==loadRevision||!el.isConnected)return;el.innerHTML='<h2>🎥 Exercício Extra do Dia</h2><p>Não foi possível carregar os vídeos. Atualize o aplicativo.</p>';}finally{if(revision===loadRevision)loading=false;}}
function openFeaturedMenu(audience,record){
 if(!coach||!uid||mediaMenu)return;
 const menu=document.createElement("dialog");mediaMenu=menu;menu.className="featured-media-menu";
 menu.setAttribute("aria-labelledby","featured-media-menu-title");
 menu.innerHTML='<h2 id="featured-media-menu-title">Vídeo extra '+esc(audience)+'</h2><button type="button" class="btn btn-primary btn-full" data-edit>'+(record?'Trocar vídeo':'Adicionar vídeo')+'</button>'+(record?'<button type="button" class="btn btn-ghost btn-full" data-remove>Remover vídeo</button>':'')+'<button type="button" class="btn btn-ghost btn-full" data-cancel>Cancelar</button>';
 menu.querySelector("[data-edit]").onclick=()=>editor(audience,record,menu);
 const removeButton=menu.querySelector("[data-remove]");
 if(removeButton)removeButton.onclick=()=>remove(audience,record);
 menu.querySelector("[data-cancel]").onclick=closeFeaturedMenu;
 menu.addEventListener("cancel",e=>{e.preventDefault();if(!uploadBusy)closeFeaturedMenu();});
 document.body.append(menu);menu.showModal();
}
function editor(audience,record,box){
 if(!coach||!uid||box!==mediaMenu)return;
 const draft=record||(audience==="feminino"?draftFemale:draftMale);
 box.innerHTML='<h2 id="featured-media-menu-title">Vídeo extra — '+esc(audience)+'</h2><form><label>Nome do exercício<input name="title" maxlength="90" required></label><label>Orientação opcional<textarea name="description" maxlength="250"></textarea></label><p class="sub">MP4, WebM ou MOV, até 100 MB. A troca vale para os alunos desta versão.</p><input name="video" type="file" accept="video/mp4,video/webm,video/quicktime" hidden><button type="button" class="btn btn-primary btn-full" data-pick>Escolher vídeo</button><button type="submit" hidden>Publicar</button><p role="status" aria-live="polite"></p><button type="button" class="btn btn-ghost btn-full" data-cancel>Cancelar</button></form>';
 const form=box.querySelector("form"),input=form.querySelector('[name="video"]'),status=form.querySelector('[role="status"]');
 form.querySelector('[name="title"]').value=draft.title||"";
 form.querySelector('[name="description"]').value=draft.description||"";
 form.querySelector("[data-pick]").onclick=()=>{if(coach&&!uploadBusy)input.click();};
 form.querySelector("[data-cancel]").onclick=()=>{if(!uploadBusy)closeFeaturedMenu();};
 input.onchange=()=>{if(input.files?.[0])form.requestSubmit();};
 form.onsubmit=async e=>{
  e.preventDefault();if(!coach||!uid||uploadBusy)return;
  const title=form.querySelector('[name="title"]').value.trim(),description=form.querySelector('[name="description"]').value.trim(),file=input.files?.[0],coachId=uid;
  if(!title||!file){status.textContent="Informe o exercício e selecione um vídeo.";return;}
  const types={"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"};
  if(!file.size||file.size>100*1024*1024||!types[file.type]){status.textContent="Use MP4, WebM ou MOV com até 100 MB.";input.value="";return;}
  uploadBusy=true;form.querySelectorAll("button,input,textarea").forEach(el=>el.disabled=true);status.textContent="Enviando vídeo…";
  const path=audience+"/"+crypto.randomUUID()+"."+types[file.type];let uploaded=false,saved=false;
  try{
   const up=await db.storage.from("exercise-featured").upload(path,file,{contentType:file.type,upsert:false});
   if(up.error)throw Error("Erro no envio: "+up.error.message);uploaded=true;
   if(!coach||uid!==coachId)throw Error("Entre novamente como coach para publicar.");
   const result=await db.from("featured_exercise_videos").upsert({audience,title,description,video_path:path,updated_by:coachId,updated_at:new Date().toISOString()},{onConflict:"audience"}).select("audience").single();
   if(result.error||!result.data)throw Error("Não foi possível confirmar a publicação. Atualize o aplicativo antes de reenviar.");
   saved=true;closeFeaturedMenu();await load();
  }catch(error){
   status.textContent=error.message||"Falha ao publicar. Verifique a conexão.";
   // Keep ambiguous uploads; never remove the active video after a network error.
   if(uploaded&&!saved)status.textContent+=" Confira a publicação ao atualizar o aplicativo antes de reenviar.";
  }finally{uploadBusy=false;input.value="";form.querySelectorAll("button,input,textarea").forEach(el=>el.disabled=false);}
 };
}
async function remove(audience,record){if(!coach||!uid||uploadBusy||!record||!confirm("Remover o vídeo "+audience+" da tela dos alunos?"))return;const r=await db.from("featured_exercise_videos").delete().eq("audience",audience);if(r.error){alert("Erro: "+r.error.message);return;}closeFeaturedMenu();await load();}
const observer=new MutationObserver(()=>{if(uid&&!document.getElementById("featured-exercise"))mount();});observer.observe(document.getElementById("app")||document.body,{childList:true,subtree:true});boot();