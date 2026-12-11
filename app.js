
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import {createDeviceAccess} from "./device-access.js?v=1.0.0";
import { createClinicalPanel } from "./clinical-panel.js?v=1.1.0";
import { createMediaLibrary } from "./media-library.js?v=1.1.0";
import { createPresentialIntake } from "./presential-intake.js?v=1.0.0";

import {dashboardTabs,createDashboardSwipe} from "./dashboard-pages.js?v=1.0.0";
import {createAppNavigation} from "./app-navigation.js?v=1.0.0";
import {createMediaHold} from "./media-hold.js?v=1.0.0";
import {createMealImageEditor} from "./meal-image-editor.js?v=1.0.0";

import { bindExerciseVideos } from "./exercise-video.js?v=1.0.1";

const APP_VERSION="10.21.0";
const PHOTO_BUCKET="evolution-photos";
const supabase=createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const deviceAccess=createDeviceAccess({db:supabase,url:SUPABASE_URL,key:SUPABASE_KEY});
let devicePollBusy=false,accessStatusUnknown=false,studentSessionPaused=false;
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=(v="")=>String(v??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
const today=()=>{const d=new Date(),p=n=>String(n).padStart(2,"0");return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`};
const fmt=d=>d?new Date(String(d).length===10?d+"T12:00:00":d).toLocaleDateString("pt-BR"):"—";
// Datas de presença no fuso do coach (Brasil), inclusive para quem viaja.
const attendanceDate=(days=0)=>{
 const date=new Date(Date.now()+days*86400000);
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
 const get=type=>parts.find(p=>p.type===type)?.value||"";
 return [get("year"),get("month"),get("day")].join("-");
};
const attendanceTime=value=>value?new Date(value).toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"}):"—";
const n=v=>Number(v||0);

let session=null,user=null,profile=null,isCoach=false,route="home",accountInactive=false,accountSuspended=false;
let suspendedStudentIds=new Set(),paymentNoticeStudentIds=new Set();
let protocolNoticeEnabled=false,protocolPhone='',protocolNoticeIds=new Set();
let paymentNoticeEnabled=false,paymentNoticeDismissed=false;
let selectedTrainingDayId=null;
let dashboardTransition="";
const demoGenderOverrides=new Map();
let selectedStudentId=null,selectedStudentProfile=null;
let studentDataLoading=false,studentSelectionRequest=0;
let lastRenderedScreenKey="";
let studentBillingPlans=new Map();
let studentPaymentRows=new Map(), studentPaymentLoadError=false;
let loadErrors={};
let data={measurements:[],meals:[],workouts:[],hormone_logs:[],students:[],skinfolds:[],progress_photos:[],
  exercise_library:[],training_plans:[],training_days:[],training_day_exercises:[],training_sessions:[],training_set_logs:[],training_checkins:[],diet_plans:[],diet_plan_meals:[]};

let photoDraft={
  front:null,
  side:null,
  back:null,
  photo_date:"",
  notes:""
};
function clearPhotoDraftType(type){
  const d=photoDraft[type];
  if(d?.url)try{URL.revokeObjectURL(d.url)}catch(_){}
  photoDraft[type]=null;
}
function clearPhotoDraft(){
  ["front","side","back"].forEach(clearPhotoDraftType);
  photoDraft.photo_date="";
  photoDraft.notes="";
}

const recordSchemas={
 measurements:[
  ["assessment_date","Data","date"],["weight","Peso","kg"],["waist","Cintura","cm"],
  ["hip","Quadril","cm"],["glute","Glúteo","cm"],["chest","Peitoral","cm"],
  ["arm_right","Braço direito","cm"],["arm_left","Braço esquerdo","cm"],
  ["forearm_right","Antebraço direito","cm"],["forearm_left","Antebraço esquerdo","cm"],
  ["thigh_right","Coxa direita","cm"],["thigh_left","Coxa esquerda","cm"],
  ["calf_right","Panturrilha direita","cm"],["calf_left","Panturrilha esquerda","cm"]
 ],
 meals:[
  ["meal_date","Data","date"],["meal_type","Refeição",""],["description","Descrição",""],
  ["calories","Calorias","kcal"],["protein","Proteína","g"],["carbs","Carboidratos","g"],["fat","Gorduras","g"]
 ],
 workouts:[
  ["workout_date","Data","date"],["workout_type","Tipo",""],["duration_minutes","Duração","min"],
  ["muscle_group","Grupo muscular",""],["intensity","Intensidade",""],
  ["calories","Calorias gastas","kcal"],["notes","Anotações",""]
 ],
 hormone_logs:[
  ["start_date","Data de início","date"],["hormone_name","Nome conforme prescrição",""],
  ["amount","Quantidade",""],["unit","Unidade",""],["frequency","Frequência",""],
  ["period","Dia/período",""],["notes","Observações",""]
 ],
 skinfolds:[
  ["assessment_date","Data","date"],["protocol","Protocolo",""],
  ["triceps","Tríceps","mm"],["subscapular","Subescapular","mm"],["chest","Peitoral","mm"],
  ["midaxillary","Axilar média","mm"],["suprailiac","Suprailíaca","mm"],
  ["abdominal","Abdominal","mm"],["thigh","Coxa","mm"]
 ]
};


if("serviceWorker" in navigator){
 navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(reg=>{
   document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!(user&&isCoach&&route==="mediaLibrary"))reg.update().catch(()=>{});});
 }).catch(()=>{});
}


function fatalScreen(message){
 if(user&&!isCoach)document.body.classList.add("student-access-denied");
 const root=document.querySelector("#app");
 if(!root)return;
 root.innerHTML=`<section class="auth"><div class="authbox" style="text-align:center">
 <img src="./coach-a-neon.svg" class="auth-logo" alt="Logo Evolução Corporal">
 <div class="eyebrow">Evolução Corporal · v${APP_VERSION}</div>
 <h1>Não foi possível iniciar</h1>
 <p class="sub">${esc(message||"Erro inesperado ao carregar o aplicativo.")}</p>
 <button class="btn btn-primary btn-full" onclick="location.reload()">Tentar novamente</button>
 </div></section>`;
}
window.addEventListener("error",e=>fatalScreen(e.message||"Erro de carregamento"));
window.addEventListener("unhandledrejection",e=>fatalScreen(e.reason?.message||String(e.reason||"Erro de conexão")));

function toast(msg,err=false){
 const x=document.createElement("div");
 x.textContent=msg;
 x.style.cssText=`position:fixed;z-index:9999;left:50%;bottom:95px;transform:translateX(-50%);max-width:88%;padding:12px 16px;border-radius:14px;color:white;font-weight:700;background:${err?"#ad1d2e":"#722336"};box-shadow:0 8px 25px #0004`;
 document.body.appendChild(x);setTimeout(()=>x.remove(),3000);
}
function loading(){return `<section class="auth"><div class="authbox" style="text-align:center"><h2>Carregando...</h2><p class="sub">Conectando ao banco de dados.</p></div></section>`}

async function init(){
 try{
 $("#app").innerHTML=loading();
 const studentToken=new URLSearchParams(location.hash.slice(1)).get("student_access");
 if(studentToken)history.replaceState(null,"",location.pathname+location.search);
 ({data:{session}}=await supabase.auth.getSession()); user=session?.user||null;
 if(studentToken && (!user || confirm("Este link abre a conta de um aluno. Deseja trocar a conta conectada neste navegador?"))){
  const result=await supabase.auth.verifyOtp({token_hash:studentToken,type:"magiclink"});
  if(result.error)toast("Este link expirou ou já foi usado. Peça um novo link ao seu coach.",true);
  else {session=result.data.session;user=session?.user||null;}
 }
 if(user && !location.hash.includes("type=recovery")) await hydrate();
 supabase.auth.onAuthStateChange((ev,s)=>{
  setTimeout(async()=>{
   try{
   session=s;user=s?.user||null;
   if(ev==="PASSWORD_RECOVERY"){showPasswordRecovery();return;}
   if(recoveryMode)return;

   // Ao voltar da câmera/galeria o Supabase pode renovar o token.
   // Não redesenhar a página nesses eventos, pois isso apagava
   // as fotos ainda não enviadas do formulário.
   if(ev==="TOKEN_REFRESHED" || ev==="INITIAL_SESSION") return;

   if(!user){
     studentSessionPaused=false;profile=null;isCoach=false;accountInactive=false;accountSuspended=false;suspendedStudentIds=new Set();paymentNoticeStudentIds=new Set();paymentNoticeEnabled=false;paymentNoticeDismissed=false;
     selectedStudentId=null;selectedStudentProfile=null;studentBillingPlans=new Map();
     studentDataLoading=false;studentSelectionRequest++;
     data={measurements:[],meals:[],workouts:[],hormone_logs:[],students:[],skinfolds:[],progress_photos:[],exercise_library:[],training_plans:[],training_days:[],training_day_exercises:[],training_sessions:[],training_set_logs:[],training_checkins:[],diet_plans:[],diet_plan_meals:[]};
     clearPhotoDraft();
     render();
     return;
   }

   await hydrate();
   render();
   }catch(err){fatalScreen(err.message);}
  },0);
 });
 if(!recoveryMode && !location.hash.includes("type=recovery"))render();
 }catch(err){console.error(err);fatalScreen(err?.message||String(err));}
}
async function hydrate(){
 loadErrors={};
 // Verificação redundante no servidor: nunca inferir permissão pelo nome do perfil.
 const currentUserId=user.id;
 const [p,c,access,coachVerification]=await Promise.all([
  supabase.from("profiles").select("*").eq("user_id",currentUserId).maybeSingle(),
  supabase.from("coach_users").select("user_id").eq("user_id",currentUserId).maybeSingle(),
  supabase.from("student_access_controls").select("is_suspended,payment_notice_enabled,protocol_notice_enabled,protocol_contact_phone").eq("user_id",currentUserId).maybeSingle(),
  supabase.rpc("is_coach")
 ]);
 if(user?.id!==currentUserId)return;
 if(p.error || (c.error && coachVerification.error)){
  throw new Error("Não foi possível verificar seu acesso. Verifique a conexão e toque em Tentar novamente.");
 }
 profile=p.data||{user_id:currentUserId,full_name:user.user_metadata?.full_name||user.email.split("@")[0],goal:user.user_metadata?.goal||"",age:"",height_cm:""};
 isCoach=(c.data?.user_id===currentUserId)||(coachVerification.error?false:coachVerification.data===true);
 accountSuspended=!isCoach && access.data?.is_suspended===true;
 protocolNoticeEnabled=!isCoach&&access.data?.protocol_notice_enabled===true;protocolPhone=access.data?.protocol_contact_phone||'';
 paymentNoticeEnabled=!isCoach && access.data?.payment_notice_enabled===true;
 if(access.error && !isCoach)throw Error("Não foi possível verificar sua liberação. Confira a conexão e tente novamente.");
 accessStatusUnknown=false;
 accountInactive=!isCoach && (!p.data || profile?.is_active!==true || accountSuspended);
 if(accountInactive){selectedStudentId=null;selectedStudentProfile=null;return;}

 if(isCoach){
   const [r,s,b,pay]=await Promise.all([
    supabase.from("profiles").select("*").order("full_name"),
    supabase.from("student_access_controls").select("user_id,is_suspended,payment_notice_enabled,protocol_notice_enabled"),
    supabase.from("student_billing_settings").select("user_id,plan_type,plan_start_date,billing_day"),
    supabase.from("student_payments").select("user_id,due_date,status").order("due_date",{ascending:false})
   ]);
   studentPaymentLoadError=!!pay.error||!!b.error;
   studentPaymentRows=new Map((pay.data||[]).map(x=>[x.user_id+':'+x.due_date,x.status]));
   if(b.error)loadErrors.student_billing_settings=b.error.message;
   else {delete loadErrors.student_billing_settings;studentBillingPlans=new Map((b.data||[]).map(x=>[x.user_id,x]));}
   if(r.error) loadErrors.students=r.error.message;
   if(s.error) loadErrors.student_access_controls=s.error.message;
   suspendedStudentIds=new Set((s.data||[]).filter(x=>x.is_suspended).map(x=>x.user_id));
   protocolNoticeIds=new Set((s.data||[]).filter(x=>x.protocol_notice_enabled).map(x=>x.user_id));
   paymentNoticeStudentIds=new Set((s.data||[]).filter(x=>x.payment_notice_enabled).map(x=>x.user_id));
   data.students=(r.data||[]).filter(x=>x.user_id!==user.id && x.is_active!==false);

   const saved=sessionStorage.getItem("evolucao_selected_student");
   selectedStudentId=(saved&&data.students.some(s=>s.user_id===saved))?saved:(data.students[0]?.user_id||null);
   selectedStudentProfile=data.students.find(s=>s.user_id===selectedStudentId)||null;
   await loadStudentData();
   if(!selectedStudentId){ await loadTrainingData(user.id); await loadDietData(user.id); }
   await loadTrainingCheckins();
 }else{
   selectedStudentId=null; selectedStudentProfile=null;
   await Promise.all(["measurements","meals","workouts","hormone_logs","skinfolds"].map(t=>loadTable(t,user.id)));
   await loadPhotos(user.id);
   await loadTrainingData(user.id);
   await loadDietData(user.id);
   await loadTrainingCheckins();
 }
}
async function loadTable(table,targetId){
 const col={measurements:"assessment_date",meals:"meal_date",workouts:"workout_date",hormone_logs:"start_date",skinfolds:"assessment_date"}[table];
 const r=await supabase.from(table).select("*").eq("user_id",targetId).order(col,{ascending:false});
 if(!isCurrentDataTarget(targetId))return;
 if(r.error){
   loadErrors[table]=r.error.message;
   data[table]=[];
 }else{
   delete loadErrors[table];
   data[table]=r.data||[];
 }
}
async function loadStudentData(){
 if(!isCoach||!selectedStudentId){
   ["measurements","meals","workouts","hormone_logs","skinfolds","progress_photos"].forEach(t=>data[t]=[]);
   return;
 }
 const targetId=selectedStudentId;
 await Promise.all([
  ...["measurements","meals","workouts","hormone_logs","skinfolds"].map(t=>loadTable(t,targetId)),
  loadPhotos(targetId),
  loadTrainingData(targetId),
  loadDietData(targetId)
 ]);
}


async function loadTrainingData(targetId){
 const keys=["training_plans","training_days","training_day_exercises","training_sessions","training_set_logs"];
 if(!targetId){keys.forEach(k=>data[k]=[]);return;}
 // Three independent requests start together instead of delaying the whole chain.
 const [lib,plans,sessions]=await Promise.all([
  supabase.from("exercise_library").select("*").order("name"),
  supabase.from("training_plans").select("*").eq("user_id",targetId).order("created_at",{ascending:false}),
  supabase.from("training_sessions").select("*").eq("user_id",targetId).order("started_at",{ascending:false}).limit(100)
 ]);
 if(!isCurrentDataTarget(targetId))return;
 const planIds=(plans.data||[]).map(x=>x.id),sessionIds=(sessions.data||[]).map(x=>x.id);
 const [days,logs]=await Promise.all([
  planIds.length?supabase.from("training_days").select("*").in("plan_id",planIds).order("position").order("created_at"):Promise.resolve({data:[]}),
  sessionIds.length?supabase.from("training_set_logs").select("*").in("session_id",sessionIds).order("set_number"):Promise.resolve({data:[]})
 ]);
 if(!isCurrentDataTarget(targetId))return;
 const dayIds=(days.data||[]).map(x=>x.id);
 const exercises=dayIds.length?await supabase.from("training_day_exercises").select("*").in("training_day_id",dayIds).order("position").order("created_at"):{data:[]};
 if(!isCurrentDataTarget(targetId))return;
 // Commit only the current student's complete response set.
 for(const [key,result] of Object.entries({exercise_library:lib,training_plans:plans,training_days:days,training_sessions:sessions,training_set_logs:logs,training_day_exercises:exercises})){
  if(result.error){loadErrors[key]=result.error.message;data[key]=[];}
  else{delete loadErrors[key];data[key]=key==="exercise_library"?(result.data||[]).filter(x=>x.is_active!==false):result.data||[];}
 }
}

async function loadTrainingCheckins(){
 if(!user){data.training_checkins=[];return;}
 // Carrega as marcações recentes de todos os alunos para o coach; o RLS
 // garante que o aluno veja somente os registros da própria conta.
 const r=await supabase.from("training_checkins")
  .select("id,user_id,training_day_id,training_title,completed_on,completed_at,source")
  .gte("completed_on",attendanceDate(-30))
  .order("completed_at",{ascending:false})
  .limit(1000);
 if(r.error){
  loadErrors.training_checkins=r.error.message;
  data.training_checkins=[];
 }else{
  delete loadErrors.training_checkins;
  data.training_checkins=r.data||[];
 }
}

function currentTrainingCheckin(dayId,uid=user?.id){
 return data.training_checkins.find(c=>c.user_id===uid
  && c.training_day_id===dayId && c.completed_on===attendanceDate())||null;
}
function studentDayCheckins(uid,date=attendanceDate()){
 return data.training_checkins.filter(c=>c.user_id===uid&&c.completed_on===date);
}
function studentCheckinIndicator(uid){
 const items=studentDayCheckins(uid);
 return `<small class="attendance-list-label ${items.length?"completed":"pending"}">${items.length?"✓ Treinou hoje":"Ainda não marcou hoje"}${items.length>1?` · ${items.length} treinos`:""}</small>`;
}
function studentCheckinToggle(day){
 const c=currentTrainingCheckin(day.id);
 if(c?.source==="session")return `<div class="attendance-toggle finished" role="status">
 <span class="attendance-square">✓</span><span>Treino concluído hoje <small>Registrado automaticamente</small></span></div>`;
 const marked=!!c;
 return `<button type="button" class="attendance-toggle training-check-toggle ${marked?"finished":""}"
  data-day="${esc(day.id)}" aria-pressed="${marked}">
  <span class="attendance-square">${marked?"✓":""}</span>
  <span>${marked?"Treino concluído hoje":"Marcar treino de hoje como concluído"}<small>${marked?"Toque para desfazer a marcação":"O coach verá esta confirmação"}</small></span>
 </button>`;
}
function studentAttendanceIntro(){
 const todayDone=studentDayCheckins(user.id);
 return `<div class="card attendance-intro">
  <div class="eyebrow">Checklist diário</div>
  <h2>${todayDone.length?"✓ Treino de hoje registrado":"Marque seu treino de hoje"}</h2>
  <p class="sub">${todayDone.length?
   `Você marcou ${todayDone.length} treino(s) hoje. Seu coach consegue acompanhar pelo painel.`:
   "Depois de terminar o treino, toque em Concluído na ficha correspondente. O coach verá seu registro."}</p>
 </div>`;
}
function coachAttendanceOverview(){
 if(loadErrors.training_checkins)return `<div class="card attendance-coach"><h2>Conclusão dos treinos</h2>
  <p class="sub">Não foi possível carregar o checklist: ${esc(loadErrors.training_checkins)}</p>
  <button type="button" class="btn btn-ghost attendance-refresh">Tentar novamente</button></div>`;
 const activeIds=new Set(data.students.map(s=>s.user_id));
 const all=data.training_checkins.filter(c=>activeIds.has(c.user_id));
 const completedToday=all.filter(c=>c.completed_on===attendanceDate());
 const studentsToday=new Set(completedToday.map(c=>c.user_id)).size;
 const today=attendanceDate();
 const [year,month,day]=today.split("-").map(Number);
 const weekday=new Date(Date.UTC(year,month-1,day)).getUTCDay();
 const weekOffset=(weekday+6)%7;
 const weekStart=attendanceDate(-weekOffset);
 const recent=all.filter(c=>c.completed_on>=weekStart&&c.completed_on<=today);
 const previous=all.filter(c=>c.completed_on<weekStart).slice(0,100);
 return `<div class="card attendance-coach">
  <div class="attendance-head"><div><div class="eyebrow">Checklist dos alunos</div><h2>Treinos concluídos</h2></div>
   <button type="button" class="btn btn-ghost attendance-refresh">↻ Atualizar</button></div>
  <div class="attendance-total"><strong>${studentsToday}</strong><span>de ${data.students.length} alunos confirmaram treino hoje</span></div>
  <p class="sub">Semana atual: ${fmt(weekStart)} a ${fmt(attendanceDate(6-weekOffset))}. Reinicia toda segunda-feira sem excluir registros.</p>
  <div class="attendance-feed">
   ${recent.length?recent.map(c=>{
    const student=data.students.find(s=>s.user_id===c.user_id);
    return `<button type="button" class="attendance-feed-row student-open" data-student="${esc(c.user_id)}" data-next="student">
     <span class="attendance-feed-icon">✓</span>
     <span class="attendance-feed-copy"><strong>${esc(student?.full_name||"Aluno")}</strong>
      <small>${esc(c.training_title)} · ${fmt(c.completed_on)} às ${attendanceTime(c.completed_at)}</small></span>
    </button>`;
   }).join(""):`<p class="sub">Nenhuma confirmação nesta semana. As marcações aparecerão aqui.</p>`}
  </div>
  <details style="margin-top:16px">
   <summary style="cursor:pointer;font-weight:600;padding:12px 0">Histórico anterior (${previous.length} registros recentes)</summary>
   <div class="attendance-feed">
    ${previous.length?previous.map(c=>{
     const student=data.students.find(s=>s.user_id===c.user_id);
     return `<button type="button" class="attendance-feed-row student-open" data-student="${esc(c.user_id)}" data-next="student">
      <span class="attendance-feed-icon">✓</span><span class="attendance-feed-copy"><strong>${esc(student?.full_name||"Aluno")}</strong>
      <small>${esc(c.training_title)} · ${fmt(c.completed_on)} às ${attendanceTime(c.completed_at)}</small></span></button>`;
    }).join(""):`<p class="sub">Nenhum registro anterior disponível nos últimos 30 dias.</p>`}
   </div>
  </details>
 </div>`;
}
function coachStudentAttendance(){
 if(!isCoach||!selectedStudentId)return "";
 const recent=data.training_checkins.filter(c=>c.user_id===selectedStudentId).slice(0,8);
 const todayDone=studentDayCheckins(selectedStudentId);
 return `<div class="card attendance-coach">
  <div class="attendance-head"><div><div class="eyebrow">Checklist de treinos</div>
   <h2>${todayDone.length?"✓ Treino concluído hoje":"Sem confirmação hoje"}</h2></div>
   <button type="button" class="btn btn-ghost attendance-refresh">↻ Atualizar</button></div>
  <p class="sub">${todayDone.length?
   `O aluno concluiu ${todayDone.length} treino(s) hoje.`:
   "Ainda não existe marcação de treino concluído para hoje."}</p>
  <div class="attendance-feed">
   ${recent.length?recent.map(c=>`<div class="attendance-feed-row">
    <span class="attendance-feed-icon">✓</span>
    <span class="attendance-feed-copy"><strong>${esc(c.training_title)}</strong>
     <small>${fmt(c.completed_on)} às ${attendanceTime(c.completed_at)} · ${c.source==="session"?"Registro do treino":"Checklist do aluno"}</small></span>
   </div>`).join(""):`<p class="sub">Nenhum treino concluído registrado nos últimos 30 dias.</p>`}
  </div>
 </div>`;
}

let attendanceRefreshBusy=false;
async function refreshAttendance(showMessage=false){
 if(!isCoach||attendanceRefreshBusy)return;
 attendanceRefreshBusy=true;
 try{
  await loadTrainingCheckins();
  if(["home","student"].includes(route))render();
  if(showMessage)toast(loadErrors.training_checkins?
   "Não foi possível atualizar o checklist. Tente novamente.":"Checklist atualizado.",
   !!loadErrors.training_checkins);
 }finally{attendanceRefreshBusy=false;}
}
async function toggleTrainingCheckin(button){
 if(isCoach||!user||accountInactive)return;
 const dayId=button.dataset.day;
 const day=data.training_days.find(d=>d.id===dayId);
 const plan=day&&data.training_plans.find(p=>p.id===day.plan_id&&p.is_active!==false&&p.user_id===user.id);
 if(!day||!plan)return toast("Treino não disponível na sua conta.",true);
 const existing=currentTrainingCheckin(dayId,user.id);
 if(existing?.source==="session")return toast("Este treino já foi concluído e registrado.",true);
 if(existing&&!confirm("Desfazer a confirmação do treino de hoje?"))return;
 button.disabled=true;
 try{
  const result=existing?
   await supabase.from("training_checkins").delete().eq("id",existing.id).eq("user_id",user.id):
   await supabase.from("training_checkins").insert({
    user_id:user.id,training_day_id:day.id,training_title:day.title,
    completed_on:attendanceDate(),source:"checklist"
   });
  if(result.error){
   if(result.error.code==="23505"){await loadTrainingCheckins();render();return;}
   return toast("Não foi possível salvar a marcação: "+result.error.message,true);
  }
  await loadTrainingCheckins();
  if(loadErrors.training_checkins)return toast("Registro salvo, mas não foi possível atualizar a tela.",true);
  toast(existing?"Marcação de hoje desfeita.":"✓ Treino concluído! Seu coach já consegue ver.");
  render();
 }catch(err){toast("Falha ao registrar treino: "+(err?.message||String(err)),true);}
 finally{if(button.isConnected)button.disabled=false;}
}

async function loadDietData(targetId){
 if(!targetId){data.diet_plans=[];data.diet_plan_meals=[];return;}
 const plans=await supabase.from("diet_plans").select("*").eq("user_id",targetId).order("created_at",{ascending:false});
 if(!isCurrentDataTarget(targetId))return;
 if(plans.error){loadErrors.diet_plans=plans.error.message;data.diet_plans=[];data.diet_plan_meals=[];return;}
 delete loadErrors.diet_plans; data.diet_plans=plans.data||[];
 const ids=data.diet_plans.map(x=>x.id);
 if(!ids.length){data.diet_plan_meals=[];return;}
 const meals=await supabase.from("diet_plan_meals").select("*").in("plan_id",ids).order("position");
 if(!isCurrentDataTarget(targetId))return;
 if(meals.error){loadErrors.diet_plan_meals=meals.error.message;data.diet_plan_meals=[];} else {delete loadErrors.diet_plan_meals;data.diet_plan_meals=meals.data||[];}
 if(!meals.error&&data.diet_plan_meals.length){
  const pictures=await supabase.from("diet_meal_images").select("meal_id,block_index,object_path").in("meal_id",data.diet_plan_meals.map(m=>m.id));
  if(!isCurrentDataTarget(targetId))return;
  if(pictures.error)loadErrors.diet_meal_images=pictures.error.message;
  else{
   delete loadErrors.diet_meal_images;
   data.diet_plan_meals.forEach(m=>{m.image_overrides=Object.fromEntries((pictures.data||[]).filter(p=>p.meal_id===m.id).map(p=>[p.block_index,p.object_path]));});
  }
 }
}

async function loadPhotos(targetId){
 const r=await supabase.from("progress_photos").select("*").eq("user_id",targetId)
   .order("photo_date",{ascending:false}).order("created_at",{ascending:false});
 if(!isCurrentDataTarget(targetId))return;
 if(r.error){
   loadErrors.progress_photos=r.error.message;
   data.progress_photos=[];
   return;
 }
 delete loadErrors.progress_photos;
 const rows=r.data||[];
 const photos=await Promise.all(rows.map(async row=>{
   const s=await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(row.storage_path,3600);
   return {...row,signed_url:s.data?.signedUrl||""};
 }));
 if(isCurrentDataTarget(targetId))data.progress_photos=photos;
}
function photoTargetId(){
 return isCoach?selectedStudentId:user.id;
}
function photoTypeLabel(type){
 return ({front:"Frente",side:"Lado",back:"Costas"})[type]||type;
}
function photoSetupWarning(){
 const msg=loadErrors.progress_photos||"";
 if(!msg)return "";
 const setup=/progress_photos|relation|does not exist|bucket|storage/i.test(msg);
 return `<div class="notice error-notice"><strong>Fotos ainda não estão configuradas.</strong><br><span class="small">${setup?"Execute o arquivo ATUALIZAR_V7_FOTOS.sql uma única vez no SQL Editor do Supabase.":esc(msg)}</span></div>`;
}
async function compressPhoto(file){
 if(!file)return null;
 if(file.size>25*1024*1024)throw new Error("A foto é muito grande. Use uma imagem de até 25 MB.");
 let bitmap=null;
 try{
   if("createImageBitmap" in window){
     bitmap=await createImageBitmap(file,{imageOrientation:"from-image"});
   }
 }catch(_){}
 if(!bitmap){
   const url=URL.createObjectURL(file);
   const img=await new Promise((resolve,reject)=>{
     const x=new Image();
     x.onload=()=>resolve(x);
     x.onerror=()=>reject(new Error("Não foi possível ler a imagem."));
     x.src=url;
   });
   URL.revokeObjectURL(url);
   bitmap=img;
 }
 const maxW=1600,maxH=2200;
 const scale=Math.min(1,maxW/bitmap.width,maxH/bitmap.height);
 const w=Math.max(1,Math.round(bitmap.width*scale));
 const h=Math.max(1,Math.round(bitmap.height*scale));
 const cv=document.createElement("canvas");cv.width=w;cv.height=h;
 const ctx=cv.getContext("2d");
 ctx.drawImage(bitmap,0,0,w,h);
 if(bitmap.close)bitmap.close();
 return await new Promise((resolve,reject)=>cv.toBlob(b=>b?resolve(b):reject(new Error("Não foi possível preparar a foto.")),"image/jpeg",0.84));
}

function savedPhotoFor(type,date){
 return data.progress_photos.find(p=>p.photo_type===type&&p.photo_date===date)||null;
}

async function saveProgressPhotoRow(targetId,photoDate,type,path,notes){
  // Histórico fotográfico: uma nova foto nunca atualiza/apaga a anterior.
  // Cada envio cria um registro próprio para preservar o antes e depois.
  const inserted=await supabase.from("progress_photos")
    .insert({
      user_id:targetId,
      photo_date:photoDate,
      photo_type:type,
      storage_path:path,
      notes
    })
    .select()
    .single();

  if(inserted.error)throw inserted.error;
  return inserted.data;
}

async function autoSaveProgressPhoto(type,file,source){
 const form=document.querySelector("#photoForm");
 if(!form||!file)return;
 const fd=new FormData(form);
 const targetId=isCoach?String(fd.get("user_id")||""):user.id;
 if(!targetId)return toast("Selecione um aluno.",true);

 const photoDate=String(fd.get("photo_date")||today());
 const notes=String(fd.get("notes")||"").trim();
 photoDraft.photo_date=photoDate;
 photoDraft.notes=notes;

 const box=document.querySelector(`[data-preview="${type}"]`);
 const status=document.querySelector("#photoDraftStatus");

 try{
   if(box){
     box.classList.add("is-uploading");
     box.innerHTML=`<div class="photo-uploading"><span class="spinner-mini"></span><strong>Salvando...</strong><small>Enviando para a nuvem</small></div>`;
   }
   if(status){
     status.classList.add("has-files");
     status.innerHTML=`<strong>Salvando ${photoTypeLabel(type).toLowerCase()}...</strong><span>Não feche o aplicativo até concluir.</span>`;
   }

   const blob=await compressPhoto(file);
   const path=`${targetId}/${photoDate}/${type}-${Date.now()}-${Math.random().toString(36).slice(2,8)}.jpg`;

   const up=await supabase.storage.from(PHOTO_BUCKET).upload(path,blob,{
     upsert:true,contentType:"image/jpeg",cacheControl:"3600"
   });
   if(up.error)throw up.error;

   await saveProgressPhotoRow(targetId,photoDate,type,path,notes);

   await loadPhotos(targetId);
   clearPhotoDraftType(type);
   toast(`✓ ${photoTypeLabel(type)} salva na nuvem e registrada no histórico.`);
   render();
 }catch(err){
   console.error(err);
   if(box){
     const d=photoDraft[type];
     box.classList.remove("is-uploading");
     box.innerHTML=d?.url
       ? `<img src="${d.url}" alt="Prévia ${photoTypeLabel(type)}"><span>Falha ao salvar · tente novamente</span>`
       : `Falha ao salvar`;
   }
   if(status){
     status.classList.remove("has-files");
     status.classList.add("photo-error");
     status.innerHTML=`<strong>Não foi possível salvar.</strong><span>${esc(err?.message||String(err))}</span>`;
   }
   toast("Não foi possível salvar a foto: "+(err?.message||String(err)),true);
 }
}
async function savePhotoNotes(){
 const form=document.querySelector("#photoForm");
 if(!form)return;
 const fd=new FormData(form);
 const targetId=isCoach?String(fd.get("user_id")||""):user.id;
 const photoDate=String(fd.get("photo_date")||today());
 const notes=String(fd.get("notes")||"").trim();
 photoDraft.notes=notes;
 if(!targetId)return;
 const hasSaved=data.progress_photos.some(p=>p.user_id===targetId&&p.photo_date===photoDate);
 if(!hasSaved)return;
 const r=await supabase.from("progress_photos").update({notes,updated_at:new Date().toISOString()})
   .eq("user_id",targetId).eq("photo_date",photoDate);
 if(r.error)return toast("Não foi possível atualizar as observações.",true);
 await loadPhotos(targetId);
 toast("Observações salvas.");
}

async function uploadProgressPhotos(form){
 const fd=new FormData(form);
 const targetId=isCoach?String(fd.get("user_id")||""):user.id;
 if(!targetId)return toast("Selecione um aluno.",true);
 const photoDate=String(photoDraft.photo_date||fd.get("photo_date")||today());
 const notes=String(photoDraft.notes||fd.get("notes")||"").trim();
 // Usa o rascunho em memória para que as fotos não desapareçam
 // mesmo se o navegador renovar a sessão ao voltar da galeria.
 const picks=[
   ["front",photoDraft.front?.file],
   ["side",photoDraft.side?.file],
   ["back",photoDraft.back?.file]
 ].filter(x=>x[1]);
 if(!picks.length)return toast("Escolha pelo menos uma foto: frente, lado ou costas.",true);

 const btn=form.querySelector('button[type="submit"]');
 if(btn){btn.disabled=true;btn.dataset.originalText=btn.textContent;btn.textContent="Enviando fotos...";}
 try{
   for(const [type,file] of picks){
     const blob=await compressPhoto(file);
     const path=`${targetId}/${photoDate}/${type}-${Date.now()}-${Math.random().toString(36).slice(2,8)}.jpg`;
     const up=await supabase.storage.from(PHOTO_BUCKET).upload(path,blob,{
       upsert:true,contentType:"image/jpeg",cacheControl:"3600"
     });
     if(up.error)throw up.error;

     await saveProgressPhotoRow(targetId,photoDate,type,path,notes);
   }
   await loadPhotos(targetId);
   clearPhotoDraft();
   toast("Fotos salvas online com sucesso.");
   render();
 }catch(err){
   console.error(err);
   toast("Não foi possível salvar as fotos: "+(err?.message||String(err)),true);
 }finally{
   if(btn){btn.disabled=false;btn.textContent=btn.dataset.originalText||"Salvar fotos";}
 }
}
async function deleteProgressPhoto(id,path){
 if(!confirm("Excluir esta foto de evolução? Esta ação remove a foto do histórico."))return;
 const r=await supabase.from("progress_photos").delete().eq("id",id);
 if(r.error)return toast("Erro ao excluir: "+r.error.message,true);
 await supabase.storage.from(PHOTO_BUCKET).remove([path]);
 await loadPhotos(photoTargetId());
 toast("Foto excluída.");
 render();
}
function photoGroups(){
 const map=new Map();
 for(const p of data.progress_photos){
   if(!map.has(p.photo_date))map.set(p.photo_date,[]);
   map.get(p.photo_date).push(p);
 }
 return [...map.entries()];
}

let photoViewerState={index:0,zoom:1};

function viewerPhotos(){
  return data.progress_photos
    .filter(p=>p.signed_url)
    .sort((a,b)=>{
      const d=String(a.photo_date||"").localeCompare(String(b.photo_date||""));
      if(d!==0)return d;
      const order={front:0,side:1,back:2};
      return (order[a.photo_type]??9)-(order[b.photo_type]??9);
    });
}

function openPhotoViewerById(id){
  const list=viewerPhotos();
  if(!list.length)return toast("Imagem indisponível.",true);

  let index=list.findIndex(p=>String(p.id)===String(id));
  if(index<0)index=0;

  photoViewerState={index,zoom:1};
  renderPhotoViewer();
}

function openPhotoViewerByUrl(url){
  const list=viewerPhotos();
  if(!list.length)return toast("Imagem indisponível.",true);

  let index=list.findIndex(p=>String(p.signed_url)===String(url));
  if(index<0)index=0;

  photoViewerState={index,zoom:1};
  renderPhotoViewer();
}

function renderPhotoViewer(){
  document.querySelector("#photoViewerOverlay")?.remove();

  const list=viewerPhotos();
  if(!list.length)return;
  const p=list[photoViewerState.index];
  if(!p)return;

  const overlay=document.createElement("div");
  overlay.id="photoViewerOverlay";
  overlay.className="photo-viewer-overlay";
  overlay.innerHTML=`
    <div class="photo-viewer" role="dialog" aria-modal="true">
      <header class="photo-viewer-head">
        <button type="button" class="viewer-close">← Voltar</button>
        <div class="viewer-title">
          <strong>${photoTypeLabel(p.photo_type)}</strong>
          <small>${fmt(p.photo_date)} · ${photoViewerState.index+1} de ${list.length}</small>
        </div>
        <button type="button" class="viewer-x" aria-label="Fechar">×</button>
      </header>

      <div class="photo-viewer-stage">
        <button type="button" class="viewer-nav viewer-prev" ${list.length<2?"hidden":""} aria-label="Foto anterior">‹</button>

        <div class="photo-viewer-scroll">
          <img
            class="photo-viewer-img"
            src="${esc(p.signed_url)}"
            alt="${photoTypeLabel(p.photo_type)} — ${fmt(p.photo_date)}"
            style="transform:scale(${photoViewerState.zoom})"
          >
        </div>

        <button type="button" class="viewer-nav viewer-next" ${list.length<2?"hidden":""} aria-label="Próxima foto">›</button>
      </div>

      <footer class="photo-viewer-foot">
        <div class="viewer-meta">
          <span>${isCoach?`Aluno: ${esc(selectedStudentName())}`:"Foto de evolução"}</span>
          ${p.notes?`<small>${esc(p.notes)}</small>`:""}
        </div>
        <div class="viewer-zoom">
          <button type="button" class="viewer-zoom-out" aria-label="Diminuir">−</button>
          <span>${Math.round(photoViewerState.zoom*100)}%</span>
          <button type="button" class="viewer-zoom-in" aria-label="Ampliar">+</button>
        </div>
      </footer>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.classList.add("photo-viewer-open");

  const close=()=>{
    overlay.remove();
    document.body.classList.remove("photo-viewer-open");
  };

  overlay.querySelector(".viewer-close").onclick=close;
  overlay.querySelector(".viewer-x").onclick=close;
  overlay.onclick=e=>{if(e.target===overlay)close()};

  overlay.querySelector(".viewer-prev").onclick=()=>{
    photoViewerState.index=(photoViewerState.index-1+list.length)%list.length;
    photoViewerState.zoom=1;
    renderPhotoViewer();
  };

  overlay.querySelector(".viewer-next").onclick=()=>{
    photoViewerState.index=(photoViewerState.index+1)%list.length;
    photoViewerState.zoom=1;
    renderPhotoViewer();
  };

  const setZoom=z=>{
    photoViewerState.zoom=Math.min(3,Math.max(1,z));
    const img=overlay.querySelector(".photo-viewer-img");
    const label=overlay.querySelector(".viewer-zoom span");
    if(img)img.style.transform=`scale(${photoViewerState.zoom})`;
    if(label)label.textContent=`${Math.round(photoViewerState.zoom*100)}%`;
  };

  overlay.querySelector(".viewer-zoom-in").onclick=()=>setZoom(photoViewerState.zoom+.5);
  overlay.querySelector(".viewer-zoom-out").onclick=()=>setZoom(photoViewerState.zoom-.5);

  const img=overlay.querySelector(".photo-viewer-img");
  if(img){
    img.ondblclick=()=>setZoom(photoViewerState.zoom>1?1:2);
  }

  let startX=null;
  const stage=overlay.querySelector(".photo-viewer-stage");
  stage.addEventListener("touchstart",e=>{
    if(photoViewerState.zoom!==1 || e.touches.length!==1)return;
    startX=e.touches[0].clientX;
  },{passive:true});
  stage.addEventListener("touchend",e=>{
    if(startX===null || photoViewerState.zoom!==1)return;
    const endX=e.changedTouches?.[0]?.clientX;
    if(endX===undefined)return;
    const dx=endX-startX;
    startX=null;
    if(Math.abs(dx)<55 || list.length<2)return;
    photoViewerState.index=dx<0
      ? (photoViewerState.index+1)%list.length
      : (photoViewerState.index-1+list.length)%list.length;
    photoViewerState.zoom=1;
    renderPhotoViewer();
  },{passive:true});
}

function photoThumb(p){
 return `<article class="photo-card">
   ${p.signed_url?`<button type="button" class="photo-frame photo-open" data-photo-id="${p.id}" aria-label="Abrir foto ${photoTypeLabel(p.photo_type)}">
     <img src="${esc(p.signed_url)}" alt="Foto ${photoTypeLabel(p.photo_type)}">
     <span class="photo-open-hint">⛶ Abrir</span>
   </button>`:`<div class="photo-frame"><div class="photo-missing">Imagem indisponível</div></div>`}
   <div class="photo-card-meta"><strong>${photoTypeLabel(p.photo_type)}</strong>
   <button type="button" class="photo-delete" data-photo-id="${p.id}" data-photo-path="${esc(p.storage_path)}">Excluir</button></div>
   ${p.notes?`<p class="small">${esc(p.notes)}</p>`:""}
 </article>`;
}
function comparisonFor(type){
 const arr=data.progress_photos.filter(p=>p.photo_type===type&&p.signed_url).sort((a,b)=>String(a.photo_date).localeCompare(String(b.photo_date)));
 if(arr.length<2)return "";
 const before=arr[0],after=arr[arr.length-1];
 return `<div class="compare-block"><h3>${photoTypeLabel(type)}</h3><div class="compare-grid">
   <div><span class="compare-label">ANTES · ${fmt(before.photo_date)}</span><button type="button" class="compare-photo-open photo-open" data-photo-id="${before.id}"><img src="${esc(before.signed_url)}" alt="Antes ${photoTypeLabel(type)}"><span>⛶ Abrir</span></button></div>
   <div><span class="compare-label">DEPOIS · ${fmt(after.photo_date)}</span><button type="button" class="compare-photo-open photo-open" data-photo-id="${after.id}"><img src="${esc(after.signed_url)}" alt="Depois ${photoTypeLabel(type)}"><span>⛶ Abrir</span></button></div>
 </div></div>`;
}
function photos(){
 const groups=photoGroups();
 const comparisons=["front","side","back"].map(comparisonFor).filter(Boolean).join("");
 return `${pageBack()}${coachStudentBanner()}
 <div class="section-head"><div><div class="eyebrow">Evolução visual</div><h1>Fotos de evolução</h1></div></div>
 ${photoSetupWarning()}
 <form id="photoForm" class="card">
   <div class="eyebrow">Registro fotográfico</div><h2>Frente, lado e costas</h2>
   <p class="sub">As fotos são armazenadas em área privada no Supabase e vinculadas somente à conta do aluno.</p>
   ${studentSelect()}
   <div class="field"><label>Data das fotos</label><input type="date" name="photo_date" value="${esc(photoDraft.photo_date||today())}" required></div><div class="notice photo-history-notice"><strong>Novo registro</strong><br><span class="small">As novas fotos serão adicionadas ao histórico. Fotos anteriores não serão substituídas.</span></div>
   <div class="photo-upload-grid">
     ${["front","side","back"].map(type=>`<div class="photo-picker">
       <span>${photoTypeLabel(type)}</span>
       <div class="photo-preview" data-preview="${type}">${(()=>{
         const date=photoDraft.photo_date||today();
         const saved=savedPhotoFor(type,date);
         if(saved?.signed_url)return `<button type="button" class="saved-preview-open photo-open" data-photo-id="${saved.id}"><img src="${esc(saved.signed_url)}" alt="Foto ${photoTypeLabel(type)} salva"><span class="saved-cloud">✓ Salva na nuvem · tocar para abrir</span></button>`;
         if(photoDraft[type]?.url)return `<img src="${photoDraft[type].url}" alt="Prévia ${photoTypeLabel(type)}"><span>${photoDraft[type].source==="gallery"?"Galeria":"Câmera"} · preparando</span>`;
         return "Nenhuma foto salva";
       })()}</div>
       <div class="photo-source-actions">
         <label class="photo-source-btn">📷 Câmera<input type="file" name="${type}_camera" accept="image/*" capture="environment" data-photo-input="${type}" data-source="camera"></label>
         <label class="photo-source-btn">🖼️ Galeria<input type="file" name="${type}_gallery" accept="image/*" data-photo-input="${type}" data-source="gallery"></label>
       </div>
     </div>`).join("")}
   </div>
   <div class="field"><label>Observações</label><textarea name="notes" placeholder="Ex.: avaliação mensal, início de fase, observações do acompanhamento...">${esc(photoDraft.notes||"")}</textarea></div>
   <div class="photo-draft-status auto-save-status" id="photoDraftStatus"><strong>Salvamento automático ativado</strong><span>Ao escolher uma foto, ela é enviada imediatamente para a nuvem.</span></div><button type="button" id="savePhotoNotes" class="btn btn-ghost btn-full">Salvar observações</button>
 </form>
 ${comparisons?`<div class="card"><div class="eyebrow">Comparação</div><h2>Antes e depois</h2>${comparisons}</div>`:""}
 <div class="card"><div class="eyebrow">Histórico</div><h2>${data.progress_photos.length} foto(s) salva(s)</h2>
   ${groups.length?groups.map(([date,items])=>`<section class="photo-date-group"><h3>${fmt(date)}</h3><div class="photo-history-grid">${items.map(photoThumb).join("")}</div></section>`).join(""):`<p class="sub">Nenhuma foto registrada ainda.</p>`}
 </div>`;
}
function bindPhotoPreviews(){
 function updateStatusIdle(){
   const el=document.querySelector("#photoDraftStatus");
   if(!el)return;
   el.classList.remove("photo-error");
   el.classList.add("auto-save-status");
   el.innerHTML=`<strong>Salvamento automático ativado</strong><span>Ao escolher uma foto, ela é enviada imediatamente para a nuvem.</span>`;
 }

 ["front","side","back"].forEach(type=>{
   const inputs=[...document.querySelectorAll(`#photoForm [data-photo-input="${type}"]`)];
   const box=document.querySelector(`[data-preview="${type}"]`);
   if(!inputs.length||!box)return;

   inputs.forEach(input=>{
     input.onchange=async()=>{
       const file=input.files?.[0];
       if(!file)return;

       inputs.filter(x=>x!==input).forEach(x=>x.value="");

       const previous=photoDraft[type];
       if(previous?.url)try{URL.revokeObjectURL(previous.url)}catch(_){}

       const url=URL.createObjectURL(file);
       photoDraft[type]={
         file,
         source:input.dataset.source||"gallery",
         url,
         name:file.name||"foto"
       };

       const dateInput=document.querySelector('#photoForm input[name="photo_date"]');
       const notesInput=document.querySelector('#photoForm textarea[name="notes"]');
       photoDraft.photo_date=dateInput?.value||today();
       photoDraft.notes=notesInput?.value||"";

       box.innerHTML=`<img src="${url}" alt="Prévia ${photoTypeLabel(type)}"><span>Preparando para salvar...</span>`;
       await autoSaveProgressPhoto(type,file,input.dataset.source||"gallery");
     };
   });
 });

 const dateInput=document.querySelector('#photoForm input[name="photo_date"]');
 const notesInput=document.querySelector('#photoForm textarea[name="notes"]');

 if(dateInput){
   if(photoDraft.photo_date)dateInput.value=photoDraft.photo_date;
   dateInput.onchange=()=>{
     photoDraft.photo_date=dateInput.value;
     render();
   };
 }
 if(notesInput){
   if(photoDraft.notes)notesInput.value=photoDraft.notes;
   notesInput.oninput=()=>photoDraft.notes=notesInput.value;
 }
 const noteBtn=document.querySelector("#savePhotoNotes");
 if(noteBtn)noteBtn.onclick=savePhotoNotes;

 updateStatusIdle();
}

function resetNavigationScroll(){
 const key=[route,selectedStudentId||user?.id||"",route==="trainingDay"?selectedTrainingDayId||"":""].join(":");
 if(key===lastRenderedScreenKey)return;
 lastRenderedScreenKey=key;
 const reset=()=>{
  if(lastRenderedScreenKey!==key)return;
  window.scrollTo({top:0,left:0,behavior:"instant"});
  for(const el of [document.scrollingElement,document.body,document.querySelector("#content")]){
   if(el){el.scrollTop=0;el.scrollLeft=0;}
  }
 };
 reset();
 // Run after the layout decorators as well, so navigation cannot inherit an old anchor.
 requestAnimationFrame(()=>{reset();requestAnimationFrame(reset);});
}
function isCurrentDataTarget(targetId){
 return !!user&&targetId===(isCoach?(selectedStudentId||user.id):user.id);
}
async function chooseStudent(id,nextRoute=null,nextDayId=null){
 if(!isCoach||!id)return;
 const request=++studentSelectionRequest;
 if(selectedStudentId!==id){
  if(selectedStudentId)clearPhotoDraft();
  for(const key of ["measurements","meals","workouts","hormone_logs","skinfolds","progress_photos","training_plans","training_days","training_day_exercises","training_sessions","training_set_logs","diet_plans","diet_plan_meals"]){data[key]=[];delete loadErrors[key];}
 }
 selectedStudentId=id;
 selectedTrainingDayId=nextDayId;
 selectedStudentProfile=data.students.find(s=>s.user_id===id)||null;
 sessionStorage.setItem("evolucao_selected_student",id);
 if(nextRoute)route=nextRoute;
 studentDataLoading=true;
 render();
 try{
  await loadStudentData();
 }catch(error){
  if(request===studentSelectionRequest)toast("Não foi possível carregar a ficha. Tente novamente.",true);
 }finally{
  if(request===studentSelectionRequest&&selectedStudentId===id){studentDataLoading=false;render();}
 }
}
function selectedStudentName(){return selectedStudentProfile?.full_name||"Aluno"}
function coachLoadWarning(){
 const errs=Object.entries(loadErrors).filter(([k])=>k!=="students");
 return errs.length?`<div class="notice error-notice"><strong>Não foi possível carregar alguns dados do aluno.</strong><br><span class="small">O acesso do Coach ao banco precisa ser liberado no Supabase. Arquivo incluído nesta versão: LIBERAR_ACESSO_COACH.sql</span></div>`:"";
}
function backTarget(){
 if(["mediaLibrary","presential","clinical","student","coach","extras"].includes(route)) return "home";
 if(route==="trainingDay") return "training";
 if(["measures","food","workouts","hormones","photos","training"].includes(route)) return isCoach&&selectedStudentId?"student":"home";
 if(route==="profile") return "home";
 return null;
}
function goBack(){
 if(appNavigation.back())return;
 const t=backTarget();
 if(t){route=t;render();}
}
function pageBack(){
 return backTarget()?`<button type="button" class="page-back" data-back>← Voltar</button>`:"";
}
async function toggleStudentSuspension(id,suspend){
 if(!isCoach||!id)return;
 const student=data.students.find(s=>s.user_id===id);
 if(!student)return toast("Aluno não encontrado.",true);
 const name=student.full_name||"este aluno";
 const message=suspend
  ?`Suspender temporariamente o acesso de ${name}?\n\nEle não poderá usar o aplicativo até sua autorização. Os dados, dietas e treinos serão preservados.`
  :`Reativar o acesso de ${name}?\n\nO aluno poderá voltar a acessar a mesma conta e todos os seus dados.`;
 if(!confirm(message))return;
 document.querySelectorAll(".student-suspend").forEach(b=>b.disabled=true);
 const result=await supabase.rpc("set_student_suspension",{target_user_id:id,suspend_access:suspend});
 if(result.error){
  document.querySelectorAll(".student-suspend").forEach(b=>b.disabled=false);
  return toast("Não foi possível alterar o acesso: "+result.error.message,true);
 }
 if(suspend)suspendedStudentIds.add(id);
 else suspendedStudentIds.delete(id);
 render();
 toast(suspend?"Acesso suspenso. Dados preservados.":"Acesso reativado para o aluno.");
}

async function toggleStudentPaymentNotice(id,showNotice){
 if(!isCoach||!id)return;
 const student=data.students.find(s=>s.user_id===id);
 if(!student)return toast("Aluno não encontrado.",true);
 const name=student.full_name||"este aluno";
 const msg=showNotice
  ?`Mostrar aviso de mensalidade pendente para ${name}?\n\nO aluno continuará podendo usar todas as funções normalmente.`
  :`Remover aviso de mensalidade de ${name}?`;
 if(!confirm(msg))return;
 document.querySelectorAll(".student-payment-toggle").forEach(b=>b.disabled=true);
 const result=await supabase.rpc("set_student_payment_notice",{target_user_id:id,show_notice:showNotice});
 if(result.error){
  document.querySelectorAll(".student-payment-toggle").forEach(b=>b.disabled=false);
  return toast("Não foi possível alterar o aviso: "+result.error.message,true);
 }
 if(showNotice)paymentNoticeStudentIds.add(id);
 else paymentNoticeStudentIds.delete(id);
 render();
 toast(showNotice?"Aviso ativado sem bloquear o aluno.":"Aviso retirado do aplicativo do aluno.");
}

async function deleteStudent(id){
 if(!isCoach||!id)return;
 const student=data.students.find(s=>s.user_id===id);
 const name=student?.full_name||"este aluno";
 if(!confirm(`Excluir ${name} da consultoria?\n\nO acesso do aluno será desativado e ele deixará de aparecer no seu painel. O histórico será preservado para evitar perda acidental.`))return;

 const r=await supabase.rpc("archive_student",{target_user_id:id});
 if(r.error){
   const missing=/archive_student|function|schema cache/i.test(r.error.message||"");
   return toast(missing?"Para ativar a exclusão, execute uma vez o arquivo ATUALIZAR_V5.sql no SQL Editor do Supabase.":"Erro ao excluir aluno: "+r.error.message,true);
 }

 data.students=data.students.filter(s=>s.user_id!==id);
 if(selectedStudentId===id){
   selectedStudentId=data.students[0]?.user_id||null;
   selectedStudentProfile=data.students.find(s=>s.user_id===selectedStudentId)||null;
   if(selectedStudentId){sessionStorage.setItem("evolucao_selected_student",selectedStudentId);await loadStudentData();}
   else {sessionStorage.removeItem("evolucao_selected_student");selectedStudentProfile=null;await loadStudentData();}
 }
 route="home";
 toast("Aluno excluído da consultoria. Histórico preservado.");
 render();
}

function recordValue(rec,key,type,unit){
 let v=rec?.[key];
 if(type==="date") return fmt(v);
 if(v===null||v===undefined||v==="") return "Não informado";
 return `${esc(v)}${unit?` ${unit}`:""}`;
}
function recordTitle(table,rec){
 if(table==="measurements")return `Avaliação corporal — ${fmt(rec.assessment_date)}`;
 if(table==="meals")return `${esc(rec.meal_type||"Refeição")} — ${fmt(rec.meal_date)}`;
 if(table==="workouts")return `${esc(rec.workout_type||"Treino")} — ${fmt(rec.workout_date)}`;
 if(table==="hormone_logs")return `${esc(rec.hormone_name||"Registro hormonal")} — ${fmt(rec.start_date)}`;
 if(table==="skinfolds")return `Avaliação profissional — ${fmt(rec.assessment_date)}`;
 return "Detalhes do registro";
}
function openRecordDetail(table,index){
 const rec=data[table]?.[Number(index)];
 if(!rec)return toast("Registro não encontrado.",true);
 const schema=recordSchemas[table]||[];
 const overlay=document.createElement("div");
 overlay.className="record-overlay";
 overlay.innerHTML=`<div class="record-modal" role="dialog" aria-modal="true">
   <div class="record-modal-head">
     <button type="button" class="record-close" aria-label="Voltar">← Voltar</button>
     <button type="button" class="record-x" aria-label="Fechar">×</button>
   </div>
   <div class="eyebrow">${isCoach?`Aluno: ${esc(selectedStudentName())}`:"Registro salvo"}</div>
   <h2>${recordTitle(table,rec)}</h2>
   <p class="sub">Estes são os dados que estão salvos online neste registro.</p>
   <div class="record-detail-grid">
     ${schema.map(([key,label,unit])=>`<div class="record-field"><span>${label}</span><strong>${recordValue(rec,key,unit==="date"?"date":"",unit==="date"?"":unit)}</strong></div>`).join("")}
   </div>
 </div>`;
 document.body.appendChild(overlay);
 const close=()=>overlay.remove();
 overlay.querySelector(".record-close").onclick=close;
 overlay.querySelector(".record-x").onclick=close;
 overlay.onclick=e=>{if(e.target===overlay)close()};
}

function inactiveView(){
 const suspended=accountSuspended && profile?.is_active!==false;
 if(suspended)return `<section class="payment-lock" role="main">
  <div class="payment-lock__panel">
   <div class="payment-lock__brand"><img src="./coach-a-neon.svg" alt=""> Evolução Corporal</div>
   <div class="payment-lock__symbol" role="img" aria-label="Cadeado indicando acesso pausado">
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
     <path d="M7 10V7a5 5 0 0 1 10 0v3" stroke="#ff9c81" stroke-width="2.2" stroke-linecap="round"/>
     <rect x="4.5" y="9.5" width="15" height="12" rx="3" fill="#e9424a" stroke="#ff9a7e" stroke-width="1.1"/>
     <circle cx="12" cy="15.3" r="1.8" fill="#fff"/>
     <path d="M12 17v1.6" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>
    </svg>
   </div>
   <div class="payment-lock__eyebrow">Aviso importante</div>
   <h1 class="payment-lock__title">ACESSO <strong>BLOQUEADO</strong></h1>
   <p class="payment-lock__description">Seu acesso ao aplicativo está temporariamente pausado. Para continuar acompanhando seus treinos, dieta e evolução, aguarde a autorização do seu coach.</p>
   <div class="payment-lock__safe">Seus treinos, dietas, fotos e avaliações continuam salvos. O acesso será liberado após a autorização do coach.</div>
   <div class="payment-lock__actions">
    <button id="inactiveCheck" class="payment-lock__check" type="button">Verificar liberação</button>
    <button id="inactiveLogout" class="payment-lock__logout" type="button">Sair da conta</button>
   </div>
   <small class="payment-lock__hint">Após falar com seu coach, toque em "Verificar liberação".</small>
  </div>
 </section>`;
 return `<section class="auth"><div class="authbox" style="text-align:center">
 <img src="./coach-a-neon.svg" class="auth-logo" alt="Logo Evolução Corporal">
 <div class="eyebrow">Consultoria online</div>
 <h1>Conta desativada</h1>
 <p class="sub">Seu acesso à consultoria foi encerrado. Entre em contato com seu coach caso precise reativar a conta.</p>
 <button id="inactiveLogout" class="btn btn-ghost btn-full">Sair</button>
 </div></section>`;
}

function leaveStudentApp(){
 if(!user||isCoach)return;
 studentSessionPaused=true;
 render();
}
async function resumeStudentApp(){
 const button=$("#resumeStudentApp");if(button)button.disabled=true;
 try{
  // Confirm the Coach's current decision before showing any saved student data.
  await hydrate();
  studentSessionPaused=false;
  render();
 }catch(error){toast("Não foi possível verificar sua liberação. Confira a conexão e tente novamente.",true);}
 finally{if(button)button.disabled=false;}
}
async function forgetStudentDevice(){
 if(!user||isCoach)return;
 if(!confirm("Desconectar esta conta deste aparelho?\n\nNa próxima entrada será necessária uma nova liberação do Coach. Para apenas sair e voltar depois, cancele esta opção e feche o aplicativo."))return;
 const result=await supabase.auth.signOut({scope:"local"});
 if(result.error)return toast("Não foi possível desconectar. Tente novamente.",true);
 deviceAccess.clear();
}
function studentExitView(){
 return `<section class="auth"><div class="authbox"><img src="./coach-a-neon.svg" class="auth-logo" alt="Evolução Corporal"><h1>Até breve, ${esc((profile?.full_name||"aluno").split(" ")[0])}!</h1><p class="sub">Pode fechar o aplicativo. Seu acesso continua salvo neste aparelho e você poderá voltar sem informar código novamente.</p><p class="small">A permissão de acesso continua sendo controlada pelo seu Coach.</p><button type="button" class="btn btn-primary btn-full" id="resumeStudentApp">Entrar no aplicativo</button><details style="margin-top:20px"><summary>Trocar de conta ou desconectar</summary><p class="small">Use apenas se quiser remover a conta deste aparelho. Será necessária uma nova liberação para entrar.</p><button type="button" class="btn btn-ghost btn-full" id="forgetStudentDevice">Desconectar este aparelho</button></details></div></section>`;
}
function render(){
 if(user&&isCoach&&route==="mediaLibrary"&&document.querySelector("#content [data-import-panel] [data-zip]"))return;
 appNavigation.sync();
 if(route!=="extras")document.querySelectorAll("#featured-exercise video").forEach(v=>v.pause());
 document.body.classList.toggle("extras-mode",!!user&&route==="extras");
 const root=$("#app");
 if(user&&["home","extras"].includes(route))root.dataset.dashboardPage=route;else delete root.dataset.dashboardPage;
 document.body.classList.toggle("clinical-mode",!!user&&isCoach&&route==="clinical");
 document.body.classList.toggle("presential-mode",!!user&&isCoach&&route==="presential");
 document.body.classList.toggle("student-session-paused",!!user&&!isCoach&&studentSessionPaused);
 document.body.classList.toggle("student-access-denied",!!user&&!isCoach&&(accountInactive||accessStatusUnknown));
 if(user&&!isCoach&&(accountInactive||accessStatusUnknown||studentSessionPaused)){
  document.querySelectorAll(".record-overlay,.photo-viewer-overlay").forEach(x=>x.remove());
  document.body.classList.remove("photo-viewer-open");
  document.querySelectorAll("video,audio").forEach(x=>x.pause());
 }
 if(!user){lastRenderedScreenKey="";root.innerHTML=authView();bindAuth();return}
 if(accessStatusUnknown&&!isCoach){root.innerHTML=`<section class="auth"><div class="authbox"><h1>Verificar acesso</h1><p class="sub">Conecte-se à internet para verificar a liberação do Coach.</p><button id="access-retry" class="btn btn-primary btn-full">Tentar novamente</button></div></section>`;$("#access-retry").onclick=refreshStudentAccess;return;}
 if(studentSessionPaused&&!isCoach){root.innerHTML=studentExitView();$("#resumeStudentApp").onclick=resumeStudentApp;$("#forgetStudentDevice").onclick=forgetStudentDevice;return;}
 if(accountInactive){
  root.innerHTML=inactiveView();
  $("#inactiveLogout").onclick=leaveStudentApp;
  const check=$("#inactiveCheck");
  if(check)check.onclick=async()=>{
    check.disabled=true;
    await refreshStudentAccess();
    if(accountInactive){toast("Aguardando liberação pelo coach.");check.disabled=false;}
  };
  return;
 }
 root.innerHTML=shell();bindShell();drawRoute();resetNavigationScroll();dashboardTransition="";
}

const CANONICAL_APP_URL="https://andresalles274-creator.github.io/Evolucao-Corporal/";
let recoveryMode=false;
function passwordRecoveryView(){
 return `<section class="auth"><div class="authbox"><img src="./coach-a-neon.svg" class="auth-logo" alt="Evolução Corporal"><div class="eyebrow">Evolução Corporal · Recuperação de acesso</div><h1>Definir nova senha</h1><p class="sub">Crie uma senha nova para entrar na sua conta. Seus treinos e dados continuam preservados.</p><form id="recoveryForm"><div class="field"><label>Nova senha</label><input name="password" type="password" minlength="6" autocomplete="new-password" required></div><div class="field"><label>Confirmar nova senha</label><input name="confirm" type="password" minlength="6" autocomplete="new-password" required></div><button class="btn btn-primary btn-full">Salvar nova senha</button></form></div></section>`;
}
function showPasswordRecovery(){
 recoveryMode=true;
 $("#app").innerHTML=passwordRecoveryView();
 $("#recoveryForm").onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.currentTarget),password=String(f.get("password")),confirm=String(f.get("confirm"));
  if(password!==confirm)return toast("As senhas não coincidem.",true);
  const button=e.currentTarget.querySelector("button");button.disabled=true;
  const result=await supabase.auth.updateUser({password});
  button.disabled=false;
  if(result.error)return toast("Não foi possível atualizar a senha: "+result.error.message,true);
  recoveryMode=false;
  history.replaceState(null,"",location.pathname);
  toast("Senha atualizada. Seu acesso foi recuperado.");
  await hydrate();render();
 };
}
function authView(){return `<section class="auth"><div class="authbox">
<img src="./coach-a-neon.svg" class="auth-logo" alt="Logo Evolução Corporal">
<div class="eyebrow">Consultoria online · v${APP_VERSION}</div><h1>Evolução Corporal</h1>
<p class="sub">André Salles • Silvana Salles<br>Hipertrofia & emagrecimento</p>
<div class="tabs"><button class="active" data-tab="login">Entrar</button><button data-tab="signup">Criar conta</button></div>
${studentDeviceView()}

<details><summary>Entrada do Coach</summary>
<form id="loginForm">
<div class="field"><label>E-mail</label><input name="email" type="email" autocomplete="email" required></div>
<div class="field"><label>Senha</label><input name="password" type="password" autocomplete="current-password" required></div>
<button class="btn btn-primary btn-full">Entrar</button>
<button type="button" id="forgot" class="btn btn-ghost btn-full" style="margin-top:10px">Esqueci minha senha</button>
</form></details>
</div></section>`}
function studentDeviceView(){
 const pending=deviceAccess.pending();
 if(pending)return `<div class="card"><h2>Aguardando liberação do Coach</h2><p class="sub">Informe ao Coach o código deste aparelho:</p><p style="font-size:1.6rem;font-weight:700;letter-spacing:2px">${esc(pending.code||"…")}</p><p class="sub">${esc(pending.email)}</p><p id="device-status" role="status" aria-live="polite">Assim que o Coach permitir, você entra automaticamente.</p><button type="button" class="btn btn-primary btn-full" id="device-check">Verificar liberação</button><button type="button" class="btn btn-ghost btn-full" id="device-cancel">Usar outro e-mail / solicitar novamente</button></div>`;
 return `<form id="studentDeviceForm"><h2>Acesso do aluno</h2><p class="sub">Informe seu e-mail cadastrado uma vez neste aparelho. Seu Coach libera a entrada e você continua conectado, sem senha.</p><div class="field"><label for="student-email">E-mail cadastrado</label><input id="student-email" name="email" type="email" autocomplete="email" required maxlength="254"></div><p id="device-status" role="status" aria-live="polite"></p><button type="submit" class="btn btn-primary btn-full">Solicitar acesso sem senha</button></form>`;
}
async function pollDeviceAccess(){
 if(devicePollBusy||user||document.hidden||!deviceAccess.pending())return;
 devicePollBusy=true;
 const message=$("#device-status"),button=$("#device-check");if(button)button.disabled=true;
 try{
  const result=await deviceAccess.check();
  if(result.status==="ready"){location.reload();return;}
  if(message)message.textContent=({pending:"Aguardando seu Coach permitir este aparelho.",approved:"Entrada liberada. Conectando…",issuing:"Conectando… Aguarde.",denied:"Acesso negado pelo Coach. Entre em contato com ele.",expired:"Solicitação expirada. Toque em Solicitar novamente.",consumed:"Este acesso já foi utilizado. Se não entrou, solicite novamente."})[result.status]||"Aguardando liberação.";
 }catch(error){if(message)message.textContent=error.message||"Confira sua conexão e tente novamente.";}
 finally{devicePollBusy=false;if(button)button.disabled=false;}
}
function bindAuth(){
 const deviceForm=$("#studentDeviceForm");
 if(deviceForm)deviceForm.onsubmit=async e=>{e.preventDefault();const button=deviceForm.querySelector("button");button.disabled=true;try{await deviceAccess.request(new FormData(deviceForm).get("email"));render();}catch(error){$("#device-status").textContent=error.message;}finally{button.disabled=false;}};
 const check=$("#device-check");if(check)check.onclick=pollDeviceAccess;
 const cancel=$("#device-cancel");if(cancel)cancel.onclick=()=>{deviceAccess.clear();render();};
 if(deviceAccess.pending())pollDeviceAccess();
 $$(".tabs button").forEach(b=>b.onclick=()=>{if(b.dataset.tab==="signup")location.assign(new URL('./cadastro.html',location.href).href);});
 $("#loginForm").onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget, f=new FormData(form);
  const btn=form.querySelector('button[type="submit"],button:not([type])');
  const originalText=btn?.textContent||"Entrar";
  if(btn){btn.disabled=true;btn.textContent="Conectando...";}
  const credentials={email:String(f.get("email")).trim(),password:String(f.get("password"))};
  try{
   let result;
   for(let attempt=0;attempt<2;attempt++){
    try{result=await supabase.auth.signInWithPassword(credentials);}
    catch(err){result={error:err};}
    const message=String(result?.error?.message||result?.error||"");
    const networkError=/failed to fetch|networkerror|fetch failed|network request failed|load failed/i.test(message);
    if(!networkError||attempt===1)break;
    await new Promise(resolve=>setTimeout(resolve,1100));
   }
   if(result?.error){
    const message=String(result.error.message||result.error);
    toast(/failed to fetch|networkerror|fetch failed|network request failed|load failed/i.test(message)
     ?"Não foi possível conectar ao servidor. Teste Wi-Fi ou dados móveis e tente novamente."
     :"Erro ao entrar: "+message,true);
   }
  }finally{if(btn){btn.disabled=false;btn.textContent=originalText;}}
 };

 $("#forgot").onclick=async()=>{
  const input=$("#loginForm input[name=email]");
  const email=String(input?.value||"").trim().toLowerCase();
  if(!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)){
    toast("Informe primeiro seu e-mail cadastrado no campo E-mail.",true);
    input?.focus();
    return;
  }
  const button=$("#forgot");
  button.disabled=true;
  const original=button.textContent;
  button.textContent="Solicitando recuperação...";
  try{
    const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:CANONICAL_APP_URL});
    if(error){
      const msg=String(error.message||"");
      toast(/rate limit|too many requests|429/i.test(msg)
        ?"Muitas solicitações. Aguarde alguns minutos antes de tentar novamente."
        :/failed to fetch|network|load failed/i.test(msg)
        ?"Falha de conexão. Confira sua internet e tente novamente."
        :"Não foi possível solicitar o link: "+msg,true);
      return;
    }
    toast("Solicitação recebida. Se o envio estiver disponível, verifique a caixa de entrada, Spam e Lixo Eletrônico do seu e-mail. Não crie outra conta.");
  }catch(err){
    toast("Não foi possível solicitar a recuperação. Verifique sua conexão e tente novamente.",true);
  }finally{
    button.disabled=false;
    button.textContent=original;
  }
 };
}

function shell(){
 const name=profile?.full_name||user.email;
 return `<div class="app${isCoach?"":" student-app"}"><header class="topbar">
 <div class="brand-wrap">${backTarget()?`<button type="button" class="top-back" data-back aria-label="Voltar">←</button>`:""}<img src="./coach-a-neon.svg" class="brand-mark" alt="Logo Evolução Corporal"><div><div class="small">Evolução Corporal <span class="version-badge">v${APP_VERSION}</span></div><div class="brand">${isCoach?"Painel do Coach":"Olá, "+esc(name.split(" ")[0])}</div></div></div>
 <div class="top-actions">${isCoach&&selectedStudentId?`<div class="active-student-chip"><span>${studentInitials(selectedStudentName())}</span><div><small>Aluno ativo</small><strong>${esc(selectedStudentName().split(" ")[0])}</strong></div></div>`:""}<div class="user-chip"><span class="avatar">${esc(name[0])}</span><button id="logout" class="btn btn-ghost" style="padding:7px 10px">Sair</button></div></div></header>
 ${!isCoach&&paymentNoticeEnabled&&!paymentNoticeDismissed?`<section class="student-payment-notice" aria-label="Aviso de mensalidade pendente">
   <button type="button" class="student-payment-dismiss" id="dismissPaymentNotice" aria-label="Fechar aviso de mensalidade">×</button>
   <img src="./payment-notice.svg" alt="Mensalidade pendente. Entre em contato com seu coach para regularizar. Você pode continuar usando o aplicativo." draggable="false">
   <p>Você pode continuar usando seus treinos e sua dieta normalmente.</p>
  </section>`:""}
 ${!isCoach&&protocolNoticeEnabled&&/^[1-9][0-9]{9,14}$/.test(protocolPhone)?`<section style="margin:12px;padding:16px;border:1px solid #ffc400;border-radius:12px;background:#181818;color:#fff"><strong style="color:#ffc400">Atenção, aluno!</strong><p>Seu coach solicita que você entre em contato para conversar sobre seu protocolo.</p><a class="btn btn-primary" style="display:block;text-align:center;background:#ffc400;color:#111" href="https://wa.me/${protocolPhone}?text=${encodeURIComponent("Olá! Gostaria de conversar sobre meu protocolo.")}" target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a></section>`:""}
 ${dashboardTabs(route)}
 <main id="content"${["home","extras"].includes(route)?' data-dashboard-page="'+route+'" role="tabpanel" aria-labelledby="dashboard-tab-'+route+'"':""} class="${dashboardTransition}"></main>
 <nav class="bottomnav">${nav("home","⌂","Visão geral")}${nav("measures","▥","Medidas")}${nav("food","◉","Alimentação")}${nav("training","✦","Meu treino")}${nav("hormones","⌁","Uso hormonal")}${nav(isCoach?"coach":"profile","♟",isCoach?"Alunos":"Meu perfil")}</nav></div>`;
}
function nav(r,i,l){return `<button class="navbtn ${(route===r||(r==="home"&&route==="extras"))?"active":""}" data-route="${r}"><span class="ico">${i}</span>${l}</button>`}
const mediaLibrary=createMediaLibrary({db:supabase,authorized:()=>isCoach&&route==="mediaLibrary"?user?.id:null,esc,notify:toast,exit:goBack,onSaved:updated=>{data.exercise_library=data.exercise_library.map(e=>updated.find(u=>u.id===e.id)||e);}});
const presentialPanel=createPresentialIntake({db:supabase,authorized:()=>isCoach&&route==="presential"?user?.id:null,notify:toast,exit:async()=>{await hydrate();goBack();}});
const clinicalPanel=createClinicalPanel({db:supabase,esc,fmt,today,authorized:()=>isCoach&&route==="clinical"?user?.id:null,notify:toast,exit:async()=>{await hydrate();goBack();},openStudent:async id=>{await hydrate();await chooseStudent(id,"student");}});
function openDashboardPage(next){
 if(!["home","extras"].includes(next)||route===next)return;
 dashboardTransition=next==="extras"?"dashboard-slide-left":"dashboard-slide-right";
 if(next==="home"&&route==="extras"&&appNavigation.back())return;
 route=next;render();
}
const dashboardSwipe=createDashboardSwipe({window,read:()=>navigationSnapshot()&&["home","extras"].includes(route)?route:null,onNavigate:openDashboardPage});
function bindShell(){
 dashboardSwipe.mount(document);
 $$("[data-dashboard-tab]").forEach(b=>b.onclick=()=>openDashboardPage(b.dataset.dashboardTab));
 $("#logout").onclick=()=>isCoach?supabase.auth.signOut():leaveStudentApp();
 if($("#dismissPaymentNotice"))$("#dismissPaymentNotice").onclick=()=>{paymentNoticeDismissed=true;$(".student-payment-notice")?.remove();};
 $$(".navbtn").forEach(b=>b.onclick=()=>{route=b.dataset.route;render()});
 $$("[data-back]").forEach(b=>b.onclick=goBack);
}
function drawRoute(){
 const c=$("#content");
 if(studentDataLoading&&isCoach&&["student","training","trainingDay","measures","food","photos","workouts","hormones"].includes(route)){
  c.innerHTML=`${pageBack()}<section class="card" aria-busy="true" role="status"><div class="eyebrow">Aluno selecionado</div><h1>${esc(selectedStudentName())}</h1><p class="sub">Carregando ficha do aluno...</p></section>`;
  bindRoute();return;
 }
 if(route==="mediaLibrary"&&isCoach){mediaLibrary.mount(c);return;}
 mediaLibrary.dispose();
 if(route==="presential"&&isCoach){presentialPanel.mount(c);return;}
 if(route==="clinical"&&isCoach){clinicalPanel.mount(c);return;}
 c.innerHTML=route==="extras"?'<section id="featured-exercise-host" aria-label="Exercícios extras"><p role="status">Carregando exercícios extras…</p></section>':route==="home"?(isCoach?coachHome():home()):route==="student"&&isCoach?studentDashboard():route==="photos"?photos():route==="measures"?measures():route==="food"?food():route==="training"?trainingView():route==="trainingDay"?trainingDayView():route==="workouts"?workouts():route==="hormones"?hormones():route==="coach"&&isCoach?coach():profileView();
 bindRoute();drawChart();
 void refreshExerciseMedia();
}

function last(a){return a?.[0]}

function activityDate(x,kind){
 const key={
   measure:"assessment_date",
   meal:"meal_date",
   workout:"workout_date",
   hormone:"start_date",
   skinfold:"assessment_date",
   photo:"photo_date"
 }[kind];
 return x?.[key]||"";
}
function recentActivities(limit=6){
 const all=[];
 data.measurements.forEach((x,i)=>all.push({kind:"measure",date:activityDate(x,"measure"),title:"Avaliação corporal",detail:`${x.weight||0} kg · cintura ${x.waist||0} cm`,route:"measures",index:i}));
 data.meals.forEach((x,i)=>all.push({kind:"meal",date:activityDate(x,"meal"),title:x.meal_type||"Alimentação",detail:`${x.calories||0} kcal`,route:"food",index:i}));
 data.workouts.forEach((x,i)=>all.push({kind:"workout",date:activityDate(x,"workout"),title:x.workout_type||"Treino",detail:`${x.duration_minutes||0} min`,route:"workouts",index:i}));
 data.hormone_logs.forEach((x,i)=>all.push({kind:"hormone",date:activityDate(x,"hormone"),title:"Registro de acompanhamento",detail:x.hormone_name||"Uso hormonal",route:"hormones",index:i}));
 data.skinfolds.forEach((x,i)=>all.push({kind:"skinfold",date:activityDate(x,"skinfold"),title:"Avaliação profissional",detail:x.protocol||"Dobras cutâneas",route:"coach",index:i}));
 data.progress_photos.forEach((x,i)=>all.push({kind:"photo",date:activityDate(x,"photo"),title:"Foto de evolução",detail:photoTypeLabel(x.photo_type),route:"photos",index:i}));
 return all.filter(x=>x.date).sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,limit);
}
function activityIcon(kind){
 return ({measure:"▥",meal:"◉",workout:"✦",hormone:"⌁",skinfold:"◇",photo:"▣"})[kind]||"•";
}
function activityTimeline(limit=6){
 const items=recentActivities(limit);
 if(!items.length)return `<div class="empty-state"><strong>Nenhum registro ainda</strong><span>Os últimos registros do acompanhamento aparecerão aqui.</span></div>`;
 return `<div class="activity-list">${items.map(x=>`<button type="button" class="activity-item" data-go="${x.route}">
   <span class="activity-icon">${activityIcon(x.kind)}</span>
   <span class="activity-copy"><strong>${esc(x.title)}</strong><small>${esc(x.detail)} · ${fmt(x.date)}</small></span>
   <span class="activity-arrow">›</span>
 </button>`).join("")}</div>`;
}
function latestActivityDate(){
 return recentActivities(50)[0]?.date||"";
}
function studentInitials(name=""){
 return name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"A";
}
function coachQuickActions(){
 if(!selectedStudentId)return "";
 return `<div class="quick-actions">
   <button class="quick-action" data-go="measures"><span>▥</span><strong>Medidas</strong><small>${data.measurements.length} registro(s)</small></button>
   <button class="quick-action" data-go="food"><span>◉</span><strong>Alimentação</strong><small>${data.meals.length} registro(s)</small></button>
   <button class="quick-action" data-go="training"><span>✦</span><strong>Meu treino</strong><small>${data.training_plans.length} ficha(s)</small></button>
   <button class="quick-action" data-go="photos"><span>▣</span><strong>Fotos</strong><small>${data.progress_photos.length} foto(s)</small></button>
 </div>`;
}

function home(){
 const m=last(data.measurements), meals=data.meals.filter(x=>x.meal_date===today()), works=data.workouts.filter(x=>x.workout_date===today());
 const kcal=meals.reduce((a,x)=>a+n(x.calories),0), train=works.reduce((a,x)=>a+n(x.duration_minutes),0);
 const target=2300, pct=Math.max(0,Math.min(100,Math.round((kcal/target)*100)));
 const first=esc((profile.full_name||"Atleta").split(" ")[0]);
 const dateTxt=new Date().toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"short"});
 return `<section class="premium-brand student-hero-neon"><div class="premium-brand-content">
 <div class="student-a-mark"><img src="./coach-a-neon.svg" alt="Evolução Corporal"></div>
 <h1><span>EVOLUÇÃO</span><small>C O R P O R A L</small></h1><div class="names">André Salles • Silvana Salles</div>
 <div class="tagline">ACOMPANHAMENTO PERSONALIZADO</div></div></section>
 <div class="welcome-row"><div><div class="eyebrow">Evolua todos os dias</div><h2>Olá, ${first}!</h2><p class="sub" style="margin:5px 0 0">Disciplina hoje. Uma versão mais forte de você amanhã.</p></div><div class="date-pill">${esc(dateTxt)}</div></div>
 <div class="metric-grid">
 <div class="metric"><div class="metric-icon">◎</div><span class="small">OBJETIVO</span><strong style="font-size:20px">${esc(profile.goal||"Definir meta")}</strong></div>
 <div class="metric"><div class="metric-icon">♙</div><span class="small">PESO ATUAL</span><strong>${m?.weight||0} kg</strong><div class="trend">Histórico online</div></div>
 <div class="metric"><div class="metric-icon">◯</div><span class="small">CINTURA</span><strong>${m?.waist||0} cm</strong><div class="trend">Acompanhe a evolução</div></div>
 <div class="metric"><div class="metric-icon">✦</div><span class="small">TREINO HOJE</span><strong>${train} min</strong><div class="trend">${works.length} treino(s)</div></div></div>
 <div class="card compact-card"><div class="eyebrow">Acesso rápido</div><h2>Registrar hoje</h2>
 <div class="quick-actions">
   <button class="quick-action" data-go="measures"><span>▥</span><strong>Medidas</strong><small>Nova avaliação</small></button>
   <button class="quick-action" data-go="food"><span>◉</span><strong>Refeição</strong><small>Registrar alimentação</small></button>
   <button class="quick-action" data-go="workouts"><span>✦</span><strong>Treino</strong><small>Registrar atividade</small></button>
   <button class="quick-action" data-go="photos"><span>▣</span><strong>Fotos</strong><small>Evolução visual</small></button>
 </div></div>
 <div class="card summary-card"><div class="ring" style="--pct:${pct}%"><div class="ring-content"><strong>${kcal}</strong><span>de ${target} kcal<br>${pct}%</span></div></div>
 <div><div class="eyebrow">Calorias de hoje</div><h2>Resumo diário</h2><div class="summary-lines">
 <div class="summary-line"><span>Consumidas</span><strong>${kcal} kcal</strong></div><div class="summary-line"><span>Restantes</span><strong>${Math.max(0,target-kcal)} kcal</strong></div><div class="summary-line"><span>Refeições</span><strong>${meals.length}</strong></div>
 </div></div></div>
 <div class="card"><div class="eyebrow">Seu progresso</div><h2>Evolução atualizada</h2><canvas id="chart"></canvas><p class="small">Gráfico baseado nas avaliações salvas no Supabase.</p></div>
 <div class="card photo-cta"><div class="eyebrow">Evolução visual</div><h2>Fotos de evolução</h2><p class="sub">Registre frente, lado e costas para acompanhar as mudanças ao longo do tempo.</p><button type="button" class="btn btn-ghost btn-full" data-go="photos">Abrir histórico de fotos</button></div>
 <div class="card quote-card"><div class="eyebrow">Consistência sempre</div><h2>Corpo forte, mente inabalável.</h2><p class="sub">Mais que treino: um estilo de vida.</p><button class="btn btn-primary" data-go="measures">+ Nova avaliação</button></div>`;
}
function coachHome(){
 const active=selectedStudentProfile;
 const lastDate=latestActivityDate();
 return `<section class="premium-brand premium-brand-compact"><div class="premium-brand-content">
 <img src="./logo-brand.jpg" class="premium-logo" alt="Logo da consultoria"><h1>Evolução Corporal</h1>
 <div class="names">André Salles • Silvana Salles</div><div class="tagline">Painel profissional</div></div></section>

 <div class="coach-welcome">
   <div><div class="eyebrow">Área profissional</div><h2>Painel do Coach</h2><p class="sub">Gerencie seus alunos e acompanhe a evolução em um só lugar.</p></div>
   <div class="coach-total"><span>${data.students.length}</span><small>aluno(s)</small></div>
   <button type="button" class="coach-site-button clinical-entry" data-go="mediaLibrary"><span class="coach-site-icon" aria-hidden="true">▣</span><span class="coach-site-copy"><strong>Biblioteca de Mídias</strong><small>Imagens, vídeos e substituições em massa</small></span></button>
   <button type="button" class="coach-site-button clinical-entry" data-go="presential"><span class="coach-site-icon" aria-hidden="true">✎</span><span class="coach-site-copy"><strong>Atendimento presencial</strong><small>Entrevista inicial, anamnese, medidas e anexos</small></span></button>
   <button type="button" class="coach-site-button clinical-entry" data-go="clinical">
     <span class="coach-site-icon" aria-hidden="true">▤</span>
     <span class="coach-site-copy"><strong>Fichas dos alunos</strong><small>Cadastros, evolução, medidas e exames</small></span>
   </button>
   <a class="coach-site-button" href="https://consultoria-andre-salles.ca-pacientes-andre.workers.dev/" target="_blank" rel="noopener noreferrer" aria-label="Abrir site da consultoria Evolução Corporal em nova aba">
     <span class="coach-site-icon" aria-hidden="true">↗</span>
     <span class="coach-site-copy"><strong>Abrir site da consultoria</strong><small>Visualizar o site Evolução Corporal</small></span>
     <span class="coach-site-arrow" aria-hidden="true">→</span>
   </a>
 </div>

 ${active?`<div class="card active-student-card">
   <div class="active-student-head"><div class="student-avatar-lg">${studentInitials(active.full_name||"Aluno")}</div>
   <div><div class="eyebrow">Aluno selecionado</div><h2>${esc(active.full_name||"Aluno")}</h2><p class="sub">${esc(active.goal||"Objetivo não informado")}${active.age?` · ${esc(active.age)} anos`:""}${active.height_cm?` · ${esc(active.height_cm)} cm`:""}</p></div></div>
   <div class="student-status-line"><span>Última atividade</span><strong>${lastDate?fmt(lastDate):"Sem registros"}</strong></div>
   ${coachQuickActions()}
   <button class="btn btn-primary btn-full student-open" data-student="${active.user_id}" data-next="student">Abrir ficha completa</button>
 </div>`:`<div class="card"><div class="empty-state"><strong>Nenhum aluno cadastrado</strong><span>Quando um aluno criar a conta, ele aparecerá aqui.</span></div></div>`}

 ${coachAttendanceOverview()}
 <div class="card"><div class="section-mini-head"><div><div class="eyebrow">Acompanhamento</div><h2>Alunos</h2></div><span class="count-pill">${data.students.length}</span></div>${studentList()}</div>

 ${active?`<div class="card"><div class="eyebrow">Atividade recente</div><h2>Últimos registros</h2>${activityTimeline(6)}</div>`:""}`;
}

const billingPlanLabels={mensal:"Mensal",trimestral:"Trimestral",semestral:"Semestral"};
function coachStudentPlan(uid){
 const x=studentBillingPlans.get(uid);
 return {type:billingPlanLabels[x?.plan_type]||"Não definido",start:x?.plan_start_date||null,period:{mensal:1,trimestral:3,semestral:6}[x?.plan_type]||0};
}
function coachPlanNextDate(uid){
 const x=coachStudentPlan(uid);
 if(!x.start||!x.period)return null;
 const [y,m,d]=x.start.split("-").map(Number);
 const now=attendanceDate();
 let offset=x.period,renewal=null;
 for(let i=0;i<120;i++,offset+=x.period){
   const mi=y*12+m-1+offset,yr=Math.floor(mi/12),mo=mi%12+1;
   renewal=[yr,String(mo).padStart(2,"0"),String(Math.min(d,new Date(Date.UTC(yr,mo,0)).getUTCDate())).padStart(2,"0")].join("-");
   if(renewal>now)break;
 }
 return renewal;
}
function paymentCycle(uid){
 const plan=coachStudentPlan(uid), student=data.students.find(s=>s.user_id===uid);
 const start=plan.start||student?.created_at?.slice(0,10);
 if(!start||!/^\d{4}-\d{2}-\d{2}$/.test(start))return null;
 const now=attendanceDate(), period=plan.period||1;
 const [y,m,d]=start.split("-").map(Number), [ny,nm]=now.split("-").map(Number);
 let offset=Math.max(0,Math.floor(((ny-y)*12+nm-m)/period)*period);
 const at=o=>{const i=y*12+m-1+o, yr=Math.floor(i/12),mo=i%12+1;return [yr,String(mo).padStart(2,"0"),String(Math.min(d,new Date(Date.UTC(yr,mo,0)).getUTCDate())).padStart(2,"0")].join("-");};
 if(at(offset)>now&&offset>0)offset-=period;
 return at(offset);
}
function paymentSwitch(uid){
 const due=paymentCycle(uid), paid=studentPaymentRows.get(uid+":"+due)==="paid";
 const unavailable=studentPaymentLoadError||!due;
 const color=paid?"#22c55e":"#ef4444";
 return `<button type="button" class="coach-paid-switch" data-payment-student="${esc(uid)}" role="switch" aria-checked="${paid}" ${unavailable?"disabled":""} style="display:inline-flex;align-items:center;gap:7px;border:0;background:transparent;padding:6px 4px;color:${color};font-size:12px;font-weight:700;white-space:nowrap"><span aria-hidden="true" style="display:inline-block;position:relative;width:34px;height:20px;border-radius:12px;background:${color};flex:none"><span style="position:absolute;top:3px;left:${paid?17:3}px;width:14px;height:14px;border-radius:50%;background:white"></span></span><span>${unavailable?"Indisponível":paid?"✓ Pago":"✕ Não pago"}</span></button>`;
}
async function savePaymentSwitch(uid,button){
 if(!isCoach||studentPaymentLoadError||!data.students.some(s=>s.user_id===uid))return;
 const due=paymentCycle(uid);if(!due)return;
 const key=uid+":"+due, paid=studentPaymentRows.get(key)!=="paid";
 document.querySelectorAll(".coach-paid-switch").forEach(b=>{if(b.dataset.paymentStudent===uid)b.disabled=true;});
 try{
 const {data:row,error}=await supabase.from("student_payments").upsert({user_id:uid,due_date:due,status:paid?"paid":"pending",paid_at:paid?new Date().toISOString():null,updated_at:new Date().toISOString()},{onConflict:"user_id,due_date"}).select("user_id,due_date,status").single();
 if(error||!row)throw Error(error?.message||"Pagamento não salvo");
 studentPaymentRows.set(key,row.status);
 }catch(e){alert("Não foi possível salvar o pagamento: "+e.message);}
 document.querySelectorAll(".coach-paid-switch").forEach(b=>{if(b.dataset.paymentStudent===uid){b.outerHTML=paymentSwitch(uid);}});
 bindPaymentSwitches();
}
function bindPaymentSwitches(){document.querySelectorAll(".coach-paid-switch").forEach(b=>b.onclick=e=>{e.stopPropagation();savePaymentSwitch(b.dataset.paymentStudent,b);});}
function coachStudentPlanCard(uid){
 const x=coachStudentPlan(uid);
 return `<div class="card coach-plan-card">
 <div class="eyebrow">Plano do aluno</div><h2>Dados da consultoria</h2>${paymentSwitch(uid)}
 <div class="coach-plan-grid">
 <div><span>PLANO CONTRATADO</span><strong>${esc(x.type)}</strong></div>
 <div><span>DATA DE INÍCIO</span><strong>${x.start?fmt(x.start):"A definir"}</strong></div>
 <div><span>PRÓXIMA RENOVAÇÃO</span><strong>${coachPlanNextDate(uid)?fmt(coachPlanNextDate(uid)):"A definir"}</strong></div>
 </div></div>`;
}

function studentDashboard(){
 if(!selectedStudentId)return `<div class="card"><div class="empty-state"><strong>Nenhum aluno selecionado</strong><span>Volte ao painel e escolha um aluno.</span></div></div>`;
 const m=last(data.measurements), meals=data.meals.filter(x=>x.meal_date===today()), works=data.workouts.filter(x=>x.workout_date===today());
 const kcal=meals.reduce((a,x)=>a+n(x.calories),0), train=works.reduce((a,x)=>a+n(x.duration_minutes),0);
 return `${pageBack()}
 <div class="student-profile-hero">
   <div class="student-avatar-xl">${studentInitials(selectedStudentName())}</div>
   <div><div class="eyebrow">Ficha do aluno</div><h1>${esc(selectedStudentName())}</h1>
   <p>${esc(selectedStudentProfile?.goal||"Objetivo não informado")}${selectedStudentProfile?.age?` · ${esc(selectedStudentProfile.age)} anos`:""}${selectedStudentProfile?.height_cm?` · ${esc(selectedStudentProfile.height_cm)} cm`:""}</p></div>
 </div>
 ${coachStudentPlanCard(selectedStudentId)}
 ${coachLoadWarning()}
 <div class="metric-grid">
   <div class="metric"><span class="small">ÚLTIMO PESO</span><strong>${m?.weight||0} kg</strong><div class="trend">${m?.assessment_date?fmt(m.assessment_date):"Sem avaliação"}</div></div>
   <div class="metric"><span class="small">CINTURA</span><strong>${m?.waist||0} cm</strong><div class="trend">${data.measurements.length} avaliação(ões)</div></div>
   <div class="metric"><span class="small">REFEIÇÕES HOJE</span><strong>${meals.length}</strong><div class="trend">${kcal} kcal</div></div>
   <div class="metric"><span class="small">TREINO HOJE</span><strong>${train} min</strong><div class="trend">${works.length} registro(s)</div></div>
 </div>

 ${coachStudentAttendance()}
 <div class="card"><div class="eyebrow">Acesso rápido</div><h2>Acompanhamento</h2>${coachQuickActions()}
 <div class="quick-actions secondary-actions">
   <button class="quick-action" data-go="hormones"><span>⌁</span><strong>Uso hormonal</strong><small>${data.hormone_logs.length} registro(s)</small></button>
   <button class="quick-action" data-go="coach"><span>◇</span><strong>Avaliação profissional</strong><small>${data.skinfolds.length} registro(s)</small></button>
 </div></div>

 <form id="coachDemoPreference" class="card" data-student="${esc(selectedStudentId)}">
 <div class="eyebrow">Demonstrações do treino</div><h2>Exemplos para este aluno</h2>
 <p class="sub">Defina qual modelo aparece primeiro na ficha de treino. O aluno poderá alternar entre os dois.</p>

 <div class="field"><label>Sexo informado</label><select name="gender">
 <option value="" ${!selectedStudentProfile?.gender?"selected":""}>Não informado</option>
 <option value="male" ${selectedStudentProfile?.gender==="male"?"selected":""}>Masculino</option>
 <option value="female" ${selectedStudentProfile?.gender==="female"?"selected":""}>Feminino</option>
 </select></div>
 <div class="field"><label>Preferência das imagens</label><select name="demonstration_preference">
 <option value="" ${!selectedStudentProfile?.demonstration_preference?"selected":""}>Sem preferência definida</option>
 <option value="male" ${selectedStudentProfile?.demonstration_preference==="male"?"selected":""}>Mostrar homem primeiro</option>
 <option value="female" ${selectedStudentProfile?.demonstration_preference==="female"?"selected":""}>Mostrar mulher primeiro</option>
 </select></div><button type="submit" class="btn btn-ghost btn-full">Salvar preferência</button></form>
 <div class="card"><div class="eyebrow">Atividade recente</div><h2>Histórico do aluno</h2>${activityTimeline(8)}</div>
 <div class="card"><div class="eyebrow">Evolução</div><h2>Gráfico de peso</h2><canvas id="chart"></canvas></div>
 <div class="card student-access-panel">
  <div class="eyebrow">AVISO DE MENSALIDADE</div>
  <h2>${paymentNoticeStudentIds.has(selectedStudentId)?"Aviso ativo":"Aviso desativado"}</h2>
  <p class="sub">O aviso aparece na tela do aluno, mas não impede o acesso aos treinos, dieta, fotos e avaliações.</p>
  <button type="button" class="btn btn-full student-payment-toggle ${paymentNoticeStudentIds.has(selectedStudentId)?"btn-primary":"btn-ghost"}" data-student="${selectedStudentId}" data-show="${paymentNoticeStudentIds.has(selectedStudentId)?"0":"1"}">${paymentNoticeStudentIds.has(selectedStudentId)?"Remover aviso":"Mostrar aviso de pagamento"}</button>
  ${suspendedStudentIds.has(selectedStudentId)?`<p class="sub">Este aluno ainda possui um bloqueio antigo de acesso.</p><button type="button" class="btn btn-ghost btn-full student-suspend" data-student="${selectedStudentId}" data-suspend="0">Reativar acesso do aluno</button>`:""}
 </div>
 <div class="card"><h2>Acesso do aluno</h2><button type="button" class="btn btn-primary btn-full student-suspend" data-student="${selectedStudentId}" data-suspend="${suspendedStudentIds.has(selectedStudentId)?"0":"1"}">Acesso ${suspendedStudentIds.has(selectedStudentId)?"negado — permitir":"permitido — negar"}</button></div>
 <details class="card"><summary>Link de acesso alternativo</summary><p class="sub">Copie o link pessoal e envie somente a este aluno. O link é de uso único e precisa ser aberto assim que recebido. Após entrar, a conta fica salva neste aparelho.</p><button type="button" class="btn btn-primary btn-full student-access-link" data-student="${selectedStudentId}" ${suspendedStudentIds.has(selectedStudentId)?"disabled":""}>Copiar acesso sem senha</button></details>
 <div class="danger-zone"><div><strong>Excluir aluno</strong><p class="small">Desativa o acesso e remove o aluno do painel. O histórico fica preservado.</p></div><button type="button" class="btn btn-danger student-delete" data-student="${selectedStudentId}">Excluir aluno</button></div>`;
}
let deviceRequestsBusy=false;
async function loadDeviceRequests(){
 const host=$("#device-request-list");if(!isCoach||!host||deviceRequestsBusy)return;
 deviceRequestsBusy=true;
 try{
  const result=await supabase.rpc("list_student_device_requests");if(result.error)throw result.error;
  host.innerHTML=(result.data||[]).map(r=>`<div class="item" style="display:block;margin:12px 0"><strong>${esc(r.full_name)}</strong><p>${esc(r.email)}</p><p>Código do aparelho: <strong>${esc(r.approval_code)}</strong></p><p class="small">${esc(r.device_label)}<br>${esc(new Date(r.created_at).toLocaleString("pt-BR"))}</p><button type="button" class="btn btn-primary" data-device-allow="${esc(r.id)}">Permitir aparelho</button> <button type="button" class="btn btn-ghost" data-device-deny="${esc(r.id)}">Negar aparelho</button><p class="device-decision-feedback small" role="status" aria-live="polite"></p></div>`).join("")||'<p class="small">Nenhuma solicitação aguardando liberação.</p>';
  host.querySelectorAll("[data-device-allow],[data-device-deny]").forEach(button=>button.onclick=async()=>{
   const allow=!!button.dataset.deviceAllow,id=button.dataset.deviceAllow||button.dataset.deviceDeny;
   const row=result.data.find(r=>r.id===id);if(!row)return;
   let code;
   if(allow){code=prompt(`Peça a ${row.full_name} o código mostrado no aparelho e digite abaixo. Isso permitirá a entrada deste aparelho e o acesso do aluno. Não aprove se o código não conferir.`);if(code===null)return;code=code.trim().toUpperCase();if(code!==row.approval_code)return toast("O código não confere. Confirme com o aluno.",true);}
   else if(!confirm(`Negar a solicitação deste aparelho para ${row.full_name}?`))return;
   const feedback=button.parentElement.querySelector(".device-decision-feedback");
   if(feedback)feedback.textContent=allow?"Liberando aparelho…":"Negando solicitação…";
   host.querySelectorAll("button").forEach(b=>b.disabled=true);
   try{
    const response=await supabase.functions.invoke("student-device-access",{body:{action:allow?"approve":"deny",id,code}});
    if(response.error||response.data?.error){
     let detail=response.data?.error;
     if(!detail&&response.error?.context?.json){try{detail=(await response.error.context.json()).error;}catch{}}
     throw Error(detail||"Não foi possível concluir a decisão. Tente novamente.");
    }
    if(allow){await hydrate();render();}else await loadDeviceRequests();
    toast(allow?"Aparelho e acesso do aluno permitidos.":"Solicitação deste aparelho negada.");
   }catch(error){if(feedback)feedback.textContent=error.message;toast(error.message,true);host.querySelectorAll("button").forEach(b=>b.disabled=false);}
  });
 }catch(error){host.textContent="Não foi possível carregar solicitações. Toque em Atualizar solicitações.";}
 finally{deviceRequestsBusy=false;}
}
async function copyStudentAccessLink(studentId,button){
 if(!isCoach||!user?.id||button.disabled)return;
 if(suspendedStudentIds.has(studentId))return toast("Primeiro altere Permitir acesso para SIM.",true);
 const original=button.textContent;button.disabled=true;button.textContent="Gerando acesso…";
 try{
  const {data:result,error}=await supabase.functions.invoke("student-access-link",{body:{student_id:studentId}});
  if(error||!result?.url)throw new Error(result?.error||"Não foi possível gerar o acesso. Confira sua conexão e tente novamente.");
  try{await navigator.clipboard.writeText(result.url);toast("Link copiado. Envie somente ao aluno. Ele é pessoal e de uso único.");}
  catch{prompt("Copie este link pessoal e envie somente ao aluno. Ele é de uso único:",result.url);}
 }catch(err){toast(err.message,true);}
 finally{button.disabled=false;button.textContent=original;}
}
function studentList(){
 return `<section class="device-access-requests" aria-label="Solicitações de acesso"><h3>Solicitações de acesso sem senha</h3><p class="small">Confirme o código com o aluno antes de permitir um novo aparelho.</p><div id="device-request-list" aria-live="polite">Carregando solicitações…</div><button type="button" class="btn btn-ghost" id="device-requests-refresh">Atualizar solicitações</button></section><div class="student-tools">
   <div class="student-search-wrap"><span>⌕</span><input id="studentSearch" type="search" placeholder="Buscar aluno pelo nome..." autocomplete="off"></div>
 </div>
 <div class="list student-list" id="studentList">${data.students.map(s=>`<div class="item student-row ${s.user_id===selectedStudentId?"selected":""} ${suspendedStudentIds.has(s.user_id)?"student-is-suspended":""}" data-student-name="${esc((s.full_name||"Aluno").toLowerCase())}">
   <button type="button" class="student-avatar-trigger" aria-label="Opções de ${esc(s.full_name||"Aluno")}"><span class="student-avatar-sm"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="15" r="9" fill="currentColor"/><path d="M8 40v-4c0-15 32-15 32 0v4z" fill="currentColor"/></svg></span></button>
   <button type="button" class="student-main student-open" data-student="${s.user_id}" data-next="student">
     <span class="student-list-copy"><strong>${esc(s.full_name||"Aluno")}</strong><small>${esc(s.goal||"Objetivo não informado")}</small><small class="coach-plan-inline">Plano: ${esc(coachStudentPlan(s.user_id).type)} · Início: ${coachStudentPlan(s.user_id).start?fmt(coachStudentPlan(s.user_id).start):"A definir"}</small>${studentCheckinIndicator(s.user_id)}</span>
     <span class="student-card-arrow" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 24h35M25 9l15 15-15 15"/></svg></span>
   </button>
   <div class="student-row-controls">
     ${paymentSwitch(s.user_id)}<span class="student-access-status">${suspendedStudentIds.has(s.user_id)?"Acesso bloqueado":"Acesso permitido"}</span>
<button type="button" role="switch" aria-checked="${protocolNoticeIds.has(s.user_id)}" class="student-protocol-toggle" data-student="${s.user_id}">${protocolNoticeIds.has(s.user_id)?"🟡 Protocolo: aviso ativo":"⚪ Protocolo: solicitar contato"}</button>
   </div>
   <dialog class="student-admin-dialog"><div class="student-admin-heading"><strong>${esc(s.full_name||"Aluno")}</strong><button type="button" class="student-admin-close" aria-label="Fechar">×</button></div><div class="student-admin-actions">
     <button type="button" class="student-payment-toggle ${paymentNoticeStudentIds.has(s.user_id)?"access-reactivate":"access-suspend"}" data-student="${s.user_id}" data-show="${paymentNoticeStudentIds.has(s.user_id)?"0":"1"}">${paymentNoticeStudentIds.has(s.user_id)?"Retirar aviso":"Avisar mensalidade"}</button>
     <button type="button" class="student-suspend ${suspendedStudentIds.has(s.user_id)?"access-reactivate":"access-suspend"}" data-student="${s.user_id}" data-suspend="${suspendedStudentIds.has(s.user_id)?"0":"1"}">Permitir acesso: ${suspendedStudentIds.has(s.user_id)?"NÃO":"SIM"}</button>
     <button type="button" class="student-access-link" data-student="${s.user_id}" ${suspendedStudentIds.has(s.user_id)?"disabled":""}>Copiar acesso sem senha</button>
     <button type="button" class="student-delete mini-danger" data-student="${s.user_id}" title="Excluir aluno">Excluir</button>
   </div></dialog>
 </div>`).join("")||`<div class="empty-state"><strong>Nenhum aluno cadastrado</strong><span>Os alunos aparecerão aqui depois do cadastro.</span></div>`}</div>`;
}
function studentSelect(){return isCoach?`<div class="field"><label>Aluno</label><select name="user_id" class="student-select" required>${data.students.map(s=>`<option value="${s.user_id}" ${s.user_id===selectedStudentId?"selected":""}>${esc(s.full_name||"Aluno")}</option>`).join("")}</select></div>`:""}
function coachStudentBanner(){return isCoach&&selectedStudentId?`<div class="student-banner"><span>Aluno selecionado</span><strong>${esc(selectedStudentName())}</strong></div>${coachLoadWarning()}`:""}
function pair(a,an,b,bn){return `<div class="row"><div class="field"><label>${a}</label><input type="number" step="0.1" name="${an}" value="0"></div><div class="field"><label>${b}</label><input type="number" step="0.1" name="${bn}" value="0"></div></div>`}
function measurePair(a,an,b,bn,m){return `<div class="row"><div class="field"><label>${a}</label><input type="number" step="0.1" name="${an}" value="${esc(m?.[an]??0)}"></div><div class="field"><label>${b}</label><input type="number" step="0.1" name="${bn}" value="${esc(m?.[bn]??0)}"></div></div>`}
function history(arr,table,dateCol,valCol,unit,labelCol=""){return `<div class="list">${arr.slice(0,20).map((x,i)=>`<button type="button" class="item history-row record-open" data-table="${table}" data-index="${i}"><div><strong>${fmt(x[dateCol])}</strong><br><small>${esc(labelCol?(x[labelCol]||"Registro"):(x.notes||"Toque para ver todos os dados"))}</small></div><div class="history-right"><strong>${x[valCol]??"—"} ${unit}</strong><span>Ver detalhes ›</span></div></button>`).join("")||"<p class='sub'>Nenhum registro ainda.</p>"}</div>`}

function measures(){const m=last(data.measurements);return `${pageBack()}${coachStudentBanner()}<div class="section-head"><div><div class="eyebrow">Avaliação corporal</div><h1>Medidas</h1></div></div>
<form id="measureForm" class="card"><div class="eyebrow">Nova avaliação</div><h2>Registre todas as medidas</h2>${studentSelect()}
<div class="field"><label>Data</label><input type="date" name="assessment_date" value="${today()}" required></div>
${measurePair("Peso (kg)","weight","Cintura (cm)","waist",m)}${measurePair("Quadril (cm)","hip","Glúteo (cm)","glute",m)}${measurePair("Peitoral (cm)","chest","Braço direito (cm)","arm_right",m)}${measurePair("Braço esquerdo (cm)","arm_left","Antebraço direito (cm)","forearm_right",m)}${measurePair("Antebraço esquerdo (cm)","forearm_left","Coxa direita (cm)","thigh_right",m)}${measurePair("Coxa esquerda (cm)","thigh_left","Panturrilha direita (cm)","calf_right",m)}
<div class="field"><label>Panturrilha esquerda (cm)</label><input type="number" step="0.1" name="calf_left" value="${esc(m?.calf_left??0)}"></div>
<button class="btn btn-primary btn-full">Salvar avaliação e atualizar gráfico</button></form>
<div class="card"><div class="eyebrow">Histórico completo</div><h2>${data.measurements.length} avaliações registradas</h2>${history(data.measurements,"measurements","assessment_date","weight","kg")}</div>`}

function dietMealBlocks(description){
 const raw=String(description||"").replace(/\\r\\n|\\n|\\r/g,"\n").replace(/\r\n?/g,"\n");
 // Shift headings may include parenthesised instructions before the colon.
 const headings=[...raw.matchAll(/^(?:(?:AP[ÓO]S\s+O|NO)\s+)?(?:PLANT[ÃA]O|TURNO)\s+(?:DIURNO|NOTURNO)[^\n]*:[ \t]*$/gim)];
 if(!headings.length)return [{heading:"",description:raw}];
 const blocks=[];
 if(raw.slice(0,headings[0].index).trim())blocks.push({heading:"",description:raw.slice(0,headings[0].index).trim()});
 headings.forEach((h,i)=>blocks.push({heading:h[0].trim(),description:raw.slice(h.index+h[0].length,headings[i+1]?.index??raw.length).trim()}));
 return blocks;
}
function dietMealPhoto(description){
 const text=String(description||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 // Separate substitutions from the primary preparation. Find carbohydrate and
 // protein independently so their ordering in the prescription does not matter.
 const d=text.replace(/^\s*opcao pratica\s*:/,"").split(/\b(?:opcao\s+b|opcao pratica|alternativa|proteina alternativa|carboidrato alternativo|observacoes|orientacoes)\s*:/)[0].replace(/\b(?:sem|nao usar|evitar|nao incluir)\s+[^.;\n]*/g,"");
 const first=rules=>rules.map(([key,re])=>({key,index:d.search(re)})).filter(x=>x.index>=0).sort((a,b)=>a.index-b.index)[0]?.key;
 const carb=first([
  ["pao",/\bpa(?:o|es)\b/],["aveia",/\b(?:aveia|mingau)\b/],
  ["massa",/\b(?:macarrao|espaguete|penne|massa)\b/],["arroz",/\barroz\b/],
  ["mandioquinha",/\b(?:mandioquinha|batata[ -]baroa)\b/],["batataDoce",/\bbatata[ -]doce\b/],
  ["batata",/\bbatata(?![ -](?:doce|baroa))\b/],["mandioca",/\b(?:mandioca|aipim)\b/],["bolo",/\bbolo\b/],["tapioca",/\b(?:tapioca|crepioca)\b/]
 ]);
 const protein=first([
  ["ovos",/\bovos?\b/],["frango",/\bfrango\b/],
  ["carne",/\b(?:carne|patinho|contrafile|maminha|file mignon)\b/],
  ["peixe",/\b(?:peixe|tilapia|pescada|salmao|sardinha|atum)\b/]
 ]);
 const photos={
  'pao:ovos':['pao-ovos','Pão com ovos'],
  'pao:frango':['pao-frango','Sanduíche de frango'],
  'arroz:frango':['arroz-frango','Arroz com frango e vegetais'],
  'arroz:carne':['arroz-carne','Arroz com carne'],
  'arroz:peixe':['arroz-peixe','Arroz com peixe'],
  'massa:frango':['macarrao-frango','Macarrão com frango'],
  'massa:carne':['macarrao-carne','Macarrão com carne moída'],
  'mandioquinha:peixe':['peixe-mandioquinha','Tilápia com purê de mandioquinha'],
  'batata:peixe':['peixe-batata','Tilápia com batata inglesa']
 };
 let selected=photos[carb+':'+protein];
 if(carb==='aveia'&&/\bbanana\b/.test(d)){
  selected=/\biogurte\b/.test(d)
   ?[/\bwhey\b/.test(d)?'iogurte-banana-aveia-whey':'aveia-banana-whey-iogurte',/\bwhey\b/.test(d)?'Iogurte com banana, aveia e whey':'Iogurte com banana e aveia']
   :['aveia-banana','Aveia com banana'];
 }
 if(carb==='pao'&&protein==='ovos'&&/\b(?:integral|forma)\b/.test(d)&&/\b(?:fruta|frutas|banana|mamao|maca)\b/.test(d))selected=['pao-ovos-frutas','Pão de forma com ovos e frutas'];
 if(!selected)return null;
 return {src:'./public/meal-images/'+selected[0]+'.jpg',label:selected[1]};
}
function dietMealCustomPhoto(meal,blockIndex){
 const path=meal?.image_overrides?.[blockIndex];
 if(typeof path!=="string"||! /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(path))return null;
 return {src:SUPABASE_URL+"/storage/v1/object/public/diet-meal-images/"+path,label:"Imagem da refeição"};
}
function dietMealPicture(meal){
 return (dietMealCustomPhoto(meal,0)||dietMealPhoto(dietMealBlocks(meal.description)[0].description))?.src||"";
}
function dietMealIllustration(description,meal=null,blockIndex=0){
 const photo=dietMealCustomPhoto(meal,blockIndex)||dietMealPhoto(description);
 const editable=meal?.id&&isCoach?' data-meal-image="'+esc(meal.id)+'" data-meal-block="'+blockIndex+'" tabindex="0" role="button" aria-label="Segure para trocar a imagem da refeição"':"";
 return photo?'<figure class="diet-meal-illustration"><img class="diet-meal-photo" src="'+esc(photo.src)+'" alt="'+esc(photo.label)+'"'+editable+' loading="lazy" onerror="this.parentElement.hidden=true"><figcaption>'+esc(photo.label)+'</figcaption></figure>':"";
}
function dietMealSections(description,meal=null){
 return dietMealBlocks(description).map((block,index)=>'<section class="diet-preparation">'+(block.heading?'<div class="diet-shift-heading">'+esc(block.heading)+'</div>':"")+dietMealIllustration(block.description,meal,index)+dietMealSectionText(block.description)+'</section>').join("");
}
function dietMealSectionText(description){
 const raw=String(description||"Sem descrição.");
 // Structured prescriptions use headings separated by periods, allowing a clean list.
 const pieces=raw.replace(/\b(PROTEÍNA|CARBOIDRATO|ACOMPANHAMENTO|OPÇÃO A|OPÇÃO B)\s*:/gi,"\n$1:").split(/\n/).map(x=>x.trim()).filter(Boolean);
 return pieces.map(piece=>{
   const match=piece.match(/^(PROTEÍNA|CARBOIDRATO|ACOMPANHAMENTO|OPÇÃO A|OPÇÃO B)\s*:\s*(.*)$/i);
   if(!match)return '<div class="diet-food-line">'+esc(piece)+'</div>';
   const label=match[1];
   const options=match[2].split(/\s+OU\s+/i).map(x=>x.trim().replace(/\.$/,"")).filter(Boolean);
   return '<div class="diet-food-group"><div class="diet-food-label">'+esc(label)+'</div><div class="diet-food-options">'+options.map((x,i)=>'<div class="diet-food-option">'+(options.length>1?'<span class="diet-food-choice">'+(i+1)+'</span>':'')+'<span>'+esc(x)+'</span></div>').join('')+'</div></div>';
 }).join("");
}
function food(){
 const active=data.diet_plans.find(x=>x.is_active!==false)||null;
 const prescribed=active?data.diet_plan_meals.filter(x=>String(x.plan_id)===String(active.id)).sort((a,b)=>(a.position||0)-(b.position||0)):[];
 const macro=(label,v,unit="g")=>v!=null&&v!==""?`<div class="metric"><span class="small">${label}</span><strong>${esc(v)}${unit}</strong></div>`:"";
 const dietStyle=`<style>
 .diet-meals{display:grid;gap:18px;margin-top:18px}
 .diet-meal{overflow:hidden;border:1px solid rgba(170,170,170,.23);border-radius:20px;background:rgba(255,255,255,.025)}
 .diet-meal-photo[data-meal-image]{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;touch-action:pan-y;cursor:pointer}
 .diet-meal-photo[data-meal-image]:focus-visible{outline:3px solid #d33;outline-offset:3px}
 .meal-image-menu{width:min(340px,85vw);border:1px solid #ddd;border-radius:18px;padding:24px;background:#fff;color:#222}
 .meal-image-menu::backdrop{background:rgba(0,0,0,.55)}
 .meal-image-menu h2{font-size:1.2rem;margin:0 0 20px}
 .meal-image-menu [role="status"]{font-size:.9rem;line-height:1.5}
 .diet-meal-photo{display:block;width:100%;height:220px;object-fit:cover;background:#222}
 .diet-meal-illustration{margin:12px 0 16px;overflow:hidden;border-radius:12px;background:#181818}
 .diet-meal-illustration[hidden]{display:none}
 .diet-meal-illustration figcaption{padding:8px 12px;font-size:.9rem;color:#ddd}
 .diet-preparation+.diet-preparation{margin-top:26px;padding-top:20px;border-top:1px solid #ffffff26}
 .diet-shift-heading{font-weight:700;margin:12px 0}
 .diet-meal-body{padding:18px}
 .diet-meal-head{display:flex;gap:12px;align-items:center;margin-bottom:15px}
 .diet-meal-head strong{display:block;font-size:1.18rem;line-height:1.3}
 .diet-food-group{margin:12px 0;padding:12px;border:1px solid rgba(255,255,255,.11);border-radius:12px;background:rgba(255,255,255,.035)}
 .diet-food-label{font-size:.78rem;letter-spacing:.08em;font-weight:800;color:#ff596b;margin-bottom:8px}
 .diet-food-options{display:grid;gap:7px}
 .diet-food-option{display:flex;gap:9px;align-items:flex-start;line-height:1.45;font-size:.97rem}
 .diet-food-choice{display:inline-flex;flex:0 0 23px;height:23px;align-items:center;justify-content:center;border-radius:50%;background:rgba(255,55,75,.13);color:#ff6472;font-size:.75rem;font-weight:700}
 .diet-food-line{padding:9px 2px;line-height:1.6;white-space:pre-line}
 .diet-meal .diet-notes{display:block;margin-top:14px;line-height:1.5;opacity:.75}
 .diet-meal-macros{display:flex;gap:9px;flex-wrap:wrap;margin-top:12px}
 </style>`;
 const planHtml=active?`<div class="card diet-plan-card"><div class="eyebrow">Plano prescrito pelo Coach</div><h2>${esc(active.title)}</h2>${active.objective?`<p class="sub">${esc(active.objective)}</p>`:""}
 <div class="diet-macros">${macro("CALORIAS",active.target_calories," kcal")}${macro("PROTEÍNA",active.target_protein)}${macro("CARBOIDRATOS",active.target_carbs)}${macro("GORDURAS",active.target_fat)}</div>
 ${active.notes?`<details class="notice"><summary><strong>Orientações gerais do plano</strong></summary><p>${esc(active.notes)}</p></details>`:""}
 <div class="diet-meals">${prescribed.map((m,i)=>`<article class="diet-meal"><div class="diet-meal-body"><div class="diet-meal-head"><span class="diet-number">${i+1}</span><div><small>${esc(m.time_label||"")}</small><strong>${esc(m.title)}</strong></div></div><div class="diet-food-content">${dietMealSections(m.description,m)}</div><div class="diet-meal-macros">${m.calories!=null?`<span>${esc(m.calories)} kcal</span>`:""}${m.protein!=null?`<span>P ${esc(m.protein)}g</span>`:""}${m.carbs!=null?`<span>C ${esc(m.carbs)}g</span>`:""}${m.fat!=null?`<span>G ${esc(m.fat)}g</span>`:""}</div>${m.notes?`<details class="diet-notes"><summary>Orientações da refeição</summary><p>${esc(m.notes)}</p></details>`:""}</div></article>`).join("")}</div></div>`:`<div class="card"><div class="empty-state"><strong>Nenhum plano alimentar ativo</strong><span>Quando o Coach prescrever uma dieta, ela aparecerá aqui organizada por refeições.</span></div></div>`;
 return `${pageBack()}${coachStudentBanner()}${dietStyle}<div class="section-head"><div><div class="eyebrow">Prescrição e acompanhamento</div><h1>Alimentação</h1></div></div>${loadErrors.diet_plans?`<div class="notice error-notice"><strong>Plano alimentar indisponível.</strong><br><span class="small">${esc(loadErrors.diet_plans)}</span></div>`:""}${planHtml}
 <details class="card food-diary"><summary><strong>Registro diário de alimentação</strong><span class="small">Opcional — abrir histórico e registrar refeição</span></summary><form id="mealForm" style="margin-top:16px"><div class="eyebrow">Nova refeição</div>${studentSelect()}<div class="field"><label>Data</label><input type="date" name="meal_date" value="${today()}" required></div><div class="field"><label>Refeição</label><select name="meal_type"><option>Café da manhã</option><option>Almoço</option><option>Lanche</option><option>Jantar</option><option>Ceia</option></select></div><div class="field"><label>Descrição</label><textarea name="description"></textarea></div>${pair("Calorias","calories","Proteína (g)","protein")}${pair("Carboidratos (g)","carbs","Gorduras (g)","fat")}<button class="btn btn-primary btn-full">Salvar refeição do dia</button></form><div style="margin-top:18px"><h3>Histórico</h3>${history(data.meals,"meals","meal_date","calories","kcal","meal_type")}</div></details>`
}

function trainingSetupWarning(){
 const msg=loadErrors.training_plans||loadErrors.exercise_library||"";
 if(!msg)return "";
 return `<div class="notice error-notice"><strong>Módulo de treinos não disponível.</strong><br><span class="small">${esc(msg)}</span></div>`;
}
function exById(id){return data.exercise_library.find(x=>String(x.id)===String(id))||null}
function dayExercises(dayId){return data.training_day_exercises.filter(x=>String(x.training_day_id)===String(dayId)).sort((a,b)=>(a.position||0)-(b.position||0))}
function planDays(planId){return data.training_days.filter(x=>String(x.plan_id)===String(planId)).sort((a,b)=>(a.position||0)-(b.position||0))}
function youtubeEmbed(url=""){
 try{
   const u=new URL(url);
   let id="";
   if(u.hostname.includes("youtu.be"))id=u.pathname.slice(1).split("/")[0];
   else if(u.hostname.includes("youtube.com")){id=u.searchParams.get("v")||u.pathname.split("/").filter(Boolean).pop();}
   return id?`https://www.youtube.com/embed/${encodeURIComponent(id)}`:"";
 }catch(_){return ""}
}
function videoEmbed(ex,compact=false){
 const url=String(ex?.video_url||"").trim();
 if(!url)return `<div class="training-video-empty"><span>▶</span><small>Sem vídeo demonstrativo</small></div>`;
 const yt=youtubeEmbed(url);
 if(yt)return `<div class="training-video ${compact?"compact":""}"><iframe data-exercise-youtube src="${esc(yt)}?enablejsapi=1&amp;playsinline=1&amp;origin=${encodeURIComponent(location.origin)}" title="Vídeo de ${esc(ex.name)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>${isCoach?'<span class="exercise-iframe-hold coach-media-hold" data-exercise-hold="video" tabindex="0" aria-label="Segure a borda superior para trocar o vídeo"></span>':""}</div>`;
 if(/\.(mp4|webm|ogg)(\?|$)/i.test(url))return `<div class="training-video ${compact?"compact":""}"><video data-exercise-repeat controls preload="metadata" playsinline src="${esc(url)}"></video></div>`;
 return `<div class="training-video-link"><a class="btn btn-ghost btn-full" href="${esc(url)}" target="_blank" rel="noopener">▶ Abrir vídeo demonstrativo</a></div>`;
}

function selectedDemoGender(ex){
 const key=String(ex?.id||"");
 const override=demoGenderOverrides.get(key);
 const studentProfile=isCoach?selectedStudentProfile:profile;
 const configured=studentProfile?.demonstration_preference;
 const selfMetadata=isCoach?null:user?.user_metadata;
 const preferred=override||configured||selfMetadata?.demonstration_preference||studentProfile?.gender||selfMetadata?.gender||"male";
 return preferred==="female"?"female":"male";
}
function validExerciseMediaUrl(value){
 return /^https:\/\/[^\s"'<>]+$/i.test(String(value||"").trim());
}
// Recognize the existing anatomical posters without restricting coach uploads.
function standardizedAnatomyUrl(value){
 const url=String(value||"").trim();
 return validExerciseMediaUrl(url)&&/^https:\/\/pub-585d42eb1aa64a67aedf483ec328d3fe\.r2\.dev\/exercise-posters\/(male|female)\/[a-z0-9-]+\.jpg(?:\?.*)?$/i.test(url)?url:"";
}
function exerciseImage(ex,compact=false,gender=null){
 const selected=gender==="female"?"female":gender==="male"?"male":selectedDemoGender(ex);
 const specificRaw=selected==="female"?ex?.female_image_url:ex?.male_image_url;
 const specific=standardizedAnatomyUrl(specificRaw);
 const general=standardizedAnatomyUrl(ex?.thumbnail_url);
 // Nunca deixar a ficha sem imagem quando existe uma imagem de execução cadastrada.
 // A specific coach-selected image takes priority over the general demonstration.
 const fallback=validExerciseMediaUrl(specificRaw)?String(specificRaw).trim():(validExerciseMediaUrl(ex?.thumbnail_url)?String(ex.thumbnail_url).trim():"");
 const url=validExerciseMediaUrl(specificRaw)?String(specificRaw).trim():(general||fallback);
 if(!url)return '<div class="exercise-media-unavailable '+(compact?"compact":"")+'"><span aria-hidden="true">▧</span><small>Ilustração anatômica padronizada em preparação</small></div>';
 const second=!specific&&/^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\/main\/exercises\/.+\/0\.jpg$/i.test(url)?url.replace(/\/0\.jpg$/i,"/1.jpg"):"";
 const pose=(src,title)=>'<figure class="exercise-pose"><img src="'+esc(src)+'" alt="'+esc(title+" — "+(ex?.name||"exercício"))+'" loading="lazy" decoding="async"><figcaption>'+esc(title)+'</figcaption></figure>';
 const mainTitle=validExerciseMediaUrl(specificRaw)?(selected==="female"?"Demonstração feminina":"Demonstração masculina"):(second?"Posição inicial":"Imagem de execução provisória");
 const note=!validExerciseMediaUrl(specificRaw)&&general?'<p class="exercise-demo-fallback">Esta versão ainda não tem imagem específica; mostrando a demonstração geral.</p>':"";
 return '<div class="exercise-pose-gallery '+(compact?"compact":"")+'">'+pose(url,mainTitle)+(second?pose(second,"Posição final"):"")+'</div>'+note;
}

function bindExerciseImageFallbacks(root=document){
 root.querySelectorAll(".exercise-pose img").forEach(img=>{
  img.onerror=()=>{
   const ex=exById(img.closest(".exercise-demo")?.dataset.exercise);
   const fallback=String(ex?.thumbnail_url||"").trim();
   if(!img.dataset.fallbackTried&&validExerciseMediaUrl(fallback)&&img.getAttribute("src")!==fallback){
    img.dataset.fallbackTried="1";img.src=fallback;
    const caption=img.closest("figure")?.querySelector("figcaption");if(caption)caption.textContent="Imagem de execução";
   }else{
    img.onerror=null;
    const figure=img.closest("figure");
    if(figure)figure.innerHTML='<p class="exercise-demo-fallback">Não foi possível carregar esta imagem. A mídia continua cadastrada; tente atualizar a página.</p>';
   }
  };
 });
}

function exerciseGuide(ex){
 const aliases=ex?.alternate_name?'<div class="exercise-aka">Também conhecido como: <strong>'+esc(ex.alternate_name)+'</strong></div>':"";
 const stages=[["1","Posição inicial",ex?.setup_cue],["2","Execução",ex?.movement_cue],["3","Retorno",ex?.return_cue]]
    .filter(step=>String(step[2]||"").trim());
 const line=(title,body,cls)=>body?'<div class="exercise-guide-callout '+cls+'"><strong>'+title+'</strong><p>'+esc(body)+'</p></div>':"";
 if(!stages.length&&!ex?.instructions)return "";
 const steps=stages.length?'<ol class="exercise-guide-steps">'+stages.map(x=>'<li><span class="guide-step-number">'+x[0]+'</span><div><strong>'+x[1]+'</strong><p>'+esc(x[2])+'</p></div></li>').join("")+'</ol>':"";
 return '<section class="exercise-guide" aria-label="Orientações para '+esc(ex?.name||"exercício")+'"><h3>Como executar</h3>'+aliases+steps+
 line("Dica rápida",ex?.quick_tip,"guide-tip")+line("Erro comum",ex?.common_mistake,"guide-error")+
 line("Orientação complementar",ex?.instructions,"guide-coach")+'</section>';
}
function exerciseMotion(ex,gender){
 const selected=gender==="female"?"female":"male";
 const specific=selected==="female"?ex?.female_video_url:ex?.male_video_url;
 // Older uploads populated only video_url; keep those coach uploads ahead of generated demos.
 const legacyUpload=/^https:\/\/gfwdfskjoiyfrbqntkou\.supabase\.co\/storage\/v1\/object\/public\/exercise-library-media\//.test(ex?.video_url||"")&&/^https:\/\/pub-585d42eb1aa64a67aedf483ec328d3fe\.r2\.dev\/exercise-videos\//.test(specific||"");
 const url=legacyUpload?ex.video_url:(validExerciseMediaUrl(specific)?specific:ex?.video_url);
 if((legacyUpload||!validExerciseMediaUrl(specific))&&validExerciseMediaUrl(url))return videoEmbed(ex,true);
 if(!validExerciseMediaUrl(url)||!/\.(mp4|webm)(\?|$)/i.test(url))return '<div class="exercise-video-pending" role="status"><small>Vídeo demonstrativo '+(selected==="female"?"feminino":"masculino")+' ainda não disponível para este exercício. Consulte as orientações e a imagem abaixo.</small></div>';
 const img=selected==="female"?ex?.female_image_url:ex?.male_image_url;
 const poster=validExerciseMediaUrl(img)?' poster="'+esc(img)+'"':"";
 const model=selected==="female"?"mulher":"homem";
 return '<section class="exercise-motion"><h3>Execução com '+model+'</h3>'+
 '<p>Repetição do movimento por até 1min30s, na velocidade original.</p>'+
 '<video data-exercise-repeat controls playsinline preload="metadata"'+poster+' src="'+esc(url)+'" aria-label="Demonstração do '+esc(ex.name)+' com '+model+'"></video>'+
 '<small>Ajuste a amplitude e a carga conforme a orientação do seu coach.</small></section>';
}
function exerciseMediaBlock(ex,gender){
 const hold=kind=>isCoach?' class="coach-media-hold" data-exercise-hold="'+kind+'" tabindex="0" aria-label="Segure para trocar '+(kind==="image"?"a imagem":"o vídeo")+' do exercício"':"";
 return '<div'+hold("video")+'>'+exerciseMotion(ex,gender)+'</div><div'+hold("image")+'>'+exerciseImage(ex,false,gender)+'</div>';
}

function exerciseDemoPanel(ex){
 const gender=selectedDemoGender(ex),id=String(ex?.id||"");
 const option=(value,label)=>'<button type="button" class="exercise-demo-switch '+(gender===value?"active":"")+'" data-gender="'+value+'" aria-pressed="'+String(gender===value)+'">'+label+'</button>';
 return '<section class="exercise-demo" data-exercise="'+esc(id)+'"><div class="exercise-demo-head"><strong>Ver execução</strong><div class="exercise-demo-options" role="group" aria-label="Modelo da demonstração">'+option("male","Homem")+option("female","Mulher")+'</div></div><div class="exercise-media-slot">'+exerciseMediaBlock(ex,gender)+'</div></section>';
}


let exerciseMediaMenu=null;
function closeExerciseMediaMenu(){exerciseMediaMenu?.remove();exerciseMediaMenu=null;}
function coachExerciseUploadEditor(ex,kind="video",gender=selectedDemoGender(ex)){
 if(!isCoach||!ex?.id||!["image","video"].includes(kind))return "";
 const label=kind==="image"?"imagem":"vídeo";
 const fields=kind==="video"?["video_url","male_video_url","female_video_url"]:["thumbnail_url","male_image_url","female_image_url"];
 return `<p class="sub">A troca vale para os alunos que usam este exercício, na versão escolhida.</p>
 <form class="exercise-upload-form" data-exercise="${esc(ex.id)}">
 <input name="kind" type="hidden" value="${kind}">
 <label>Mostrar para<select name="audience"><option value="male" ${gender==="male"?"selected":""}>Demonstração masculina</option><option value="female" ${gender==="female"?"selected":""}>Demonstração feminina</option><option value="all">Homens e mulheres</option></select></label>
 <input name="media" type="file" accept="${kind==="image"?"image/jpeg,image/png,image/webp":"video/mp4,video/webm"}" hidden>
 <button type="button" class="btn btn-primary btn-full" data-pick-exercise-media>Trocar ${label}</button>
 <button type="submit" hidden>Salvar</button>
 <p class="exercise-upload-status" role="status" aria-live="polite"></p></form>
 ${fields.some(k=>ex[k])?`<button type="button" class="btn btn-ghost btn-full" data-remove-exercise-media="${kind}">Remover ${label} de todas as versões</button>`:""}`;
}
function openExerciseMediaMenu(target){
 if(!isCoach||!user?.id||exerciseMediaMenu)return;
 const ex=exById(target.closest(".exercise-demo")?.dataset.exercise),kind=target.dataset.exerciseHold;
 if(!ex||!["image","video"].includes(kind))return;
 target.querySelectorAll("video").forEach(v=>v.pause());
 const menu=document.createElement("dialog");exerciseMediaMenu=menu;menu.className="exercise-media-menu";
 menu.setAttribute("aria-labelledby","exercise-media-menu-title");
 menu.innerHTML='<h2 id="exercise-media-menu-title">'+esc(ex.name)+'</h2>'+coachExerciseUploadEditor(ex,kind)+'<button type="button" class="btn btn-ghost btn-full" data-close-media>Cancelar</button>';
 const form=menu.querySelector("form"),input=form.querySelector('[name="media"]');
 form.onsubmit=e=>{e.preventDefault();uploadExerciseMedia(form);};
 form.querySelector("[data-pick-exercise-media]").onclick=()=>{if(isCoach)input.click();};
 input.onchange=async()=>{if(input.files?.[0]){await uploadExerciseMedia(form);input.value="";}};
 const busy=()=>form.querySelector('button[type="submit"]').disabled;
 menu.querySelector("[data-close-media]").onclick=()=>{if(!busy())closeExerciseMediaMenu();};
 menu.addEventListener("cancel",e=>{e.preventDefault();if(!busy())closeExerciseMediaMenu();});
 const remove=menu.querySelector("[data-remove-exercise-media]");
 if(remove)remove.onclick=()=>{if(!busy())removeExerciseMedia(ex.id,kind,remove);};
 document.body.append(menu);menu.showModal();
}
async function uploadExerciseMedia(form){
 if(!isCoach||!user?.id)return;
 const ex=exById(form.dataset.exercise);
 if(!ex)return;
 const f=new FormData(form),kind=f.get("kind"),audience=f.get("audience"),file=f.get("media");
 const status=form.querySelector(".exercise-upload-status"),button=form.querySelector('button[type="submit"]');
 const imageTypes={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
 const videoTypes={"video/mp4":"mp4","video/webm":"webm"};
 if(!["image","video"].includes(kind)||!["all","male","female"].includes(audience))return;
 const types=kind==="image"?imageTypes:videoTypes;
 if(!file?.size||!types[file.type]||file.size>(kind==="image"?10:50)*1024*1024){
  status.textContent=kind==="image"?"Escolha JPG, PNG ou WebP com até 10 MB.":"Escolha MP4 ou WebM com até 50 MB.";return;
 }
 if(button.disabled)return;
 button.disabled=true;
 const inputs=[...form.querySelectorAll("input,select,button")];inputs.forEach(el=>el.disabled=true);
 status.textContent="Enviando arquivo… Aguarde sem fechar esta tela.";
 const path=user.id+"/"+ex.id+"/"+crypto.randomUUID()+"."+types[file.type];
 let uploaded=false;
 try{
  const up=await supabase.storage.from("exercise-library-media").upload(path,file,{contentType:file.type,upsert:false,cacheControl:"3600"});
  if(up.error)throw new Error("Não foi possível enviar: "+up.error.message);
  uploaded=true;
  const {data:publicData}=supabase.storage.from("exercise-library-media").getPublicUrl(path);
  if(!validExerciseMediaUrl(publicData?.publicUrl))throw new Error("Não foi possível obter o endereço do arquivo.");
  const url=publicData.publicUrl,patch={updated_at:new Date().toISOString()};
  if(kind==="image"){
   if(audience==="all")Object.assign(patch,{thumbnail_url:url,male_image_url:url,female_image_url:url});
   else patch[audience+"_image_url"]=url;
  }else{
   if(audience==="all")Object.assign(patch,{video_url:url,male_video_url:url,female_video_url:url});
   else patch[audience+"_video_url"]=url;
  }
  status.textContent="Publicando na biblioteca…";
  const saved=await supabase.from("exercise_library").update(patch).eq("id",ex.id).select("id").maybeSingle();
  if(saved.error||!saved.data){
   await supabase.storage.from("exercise-library-media").remove([path]);uploaded=false;
   throw new Error("Não foi possível publicar. Sua mídia anterior foi mantida. Verifique sua permissão de coach.");
  }
  Object.assign(ex,patch);
  const y=window.scrollY;
  render();requestAnimationFrame(()=>window.scrollTo(0,y));
  toast(kind==="image"?"Imagem publicada para os alunos.":"Vídeo publicado para os alunos.");
 }catch(e){
  status.textContent=e.message||"Falha no envio. Verifique sua conexão.";
  if(uploaded)status.textContent+=" Atualize a ficha para conferir se a publicação foi concluída antes de reenviar.";
 }finally{button.disabled=false;inputs.forEach(el=>el.disabled=false)}
}

function coachExerciseImageEditor(){
 const image=(url,label)=>validExerciseMediaUrl(url)?'<figure class="coach-demo-thumb"><img src="'+esc(url)+'" loading="lazy" alt="'+esc(label)+'"><figcaption>'+esc(label)+'</figcaption></figure>':'<div class="coach-demo-thumb empty"><small>'+esc(label)+': pendente</small></div>';
 return '<details class="card exercise-images-editor"><summary><strong>Imagens dos exercícios</strong><small>Organizar fotos masculina, feminina e geral</small></summary>'+
 '<p class="sub">Salve os links de fotos reais de cada exercício. Fotos específicas aparecem automaticamente conforme a preferência do aluno; a imagem geral continua disponível como alternativa.</p>'+
 '<div class="exercise-image-editor-list">'+data.exercise_library.map(ex=>
  '<form class="exercise-image-form" data-exercise="'+esc(ex.id)+'"><div class="exercise-image-editor-head"><strong>'+esc(ex.name)+'</strong><small>'+esc(ex.muscle_group||"")+'</small></div>'+
  '<div class="coach-demo-previews">'+image(ex.male_image_url,"Homem")+image(ex.female_image_url,"Mulher")+'</div>'+
  '<label class="exercise-image-label">Imagem de homem</label><input type="url" name="male_image_url" placeholder="https://.../homem.jpg" value="'+esc(ex.male_image_url||"")+'">'+
  '<label class="exercise-image-label">Imagem de mulher</label><input type="url" name="female_image_url" placeholder="https://.../mulher.jpg" value="'+esc(ex.female_image_url||"")+'">'+
  '<label class="exercise-image-label">Imagem geral (alternativa)</label><input type="url" name="thumbnail_url" placeholder="https://.../geral.jpg" value="'+esc(ex.thumbnail_url||"")+'">'+
  '<details class="exercise-guide-editor"><summary>Editar explicação deste exercício</summary>'+
  '<label>Também conhecido como</label><input name="alternate_name" value="'+esc(ex.alternate_name||"")+'">'+
  '<label>Posição inicial</label><textarea name="setup_cue" rows="3">'+esc(ex.setup_cue||"")+'</textarea>'+
  '<label>Execução</label><textarea name="movement_cue" rows="3">'+esc(ex.movement_cue||"")+'</textarea>'+
  '<label>Retorno</label><textarea name="return_cue" rows="3">'+esc(ex.return_cue||"")+'</textarea>'+
  '<label>Dica rápida</label><textarea name="quick_tip" rows="2">'+esc(ex.quick_tip||"")+'</textarea>'+
  '<label>Erro comum</label><textarea name="common_mistake" rows="2">'+esc(ex.common_mistake||"")+'</textarea></details>'+
  '<button type="submit" class="btn btn-ghost">Salvar imagens e orientações</button></form>').join("")+'</div></details>';
}
async function editExerciseImage(form){
 if(!isCoach)return;
 const id=form.dataset.exercise,f=new FormData(form);
 const imageFields=["male_image_url","female_image_url","thumbnail_url"];
 const guideFields=["alternate_name","setup_cue","movement_cue","return_cue","quick_tip","common_mistake"];
 const values={};
 for(const key of imageFields){
  const url=String(f.get(key)||"").trim();
  if(url&&!validExerciseMediaUrl(url))return toast("Use links HTTPS válidos para as imagens.",true);
  values[key]=url||null;
 }
 for(const key of guideFields)values[key]=String(f.get(key)||"").trim()||null;
 const button=form.querySelector('button[type="submit"]');
 if(button)button.disabled=true;
 try{
  const result=await supabase.from("exercise_library").update({...values,updated_at:new Date().toISOString()}).eq("id",id).select("id").maybeSingle();
  if(result.error||!result.data)return toast("Não foi possível salvar as imagens. Verifique sua permissão de coach.",true);
  toast("Imagens e orientações salvas.");
  await loadTrainingData(selectedStudentId||user.id);
  render();
 }catch(e){toast("Falha de conexão ao salvar as imagens.",true)}
 finally{if(button)button.disabled=false}
}

function trainingView(){
 return isCoach?coachTrainingView():studentTrainingView();
}
function coachTrainingView(){
 const plans=data.training_plans.filter(x=>x.is_active!==false);
 return `${pageBack()}${coachStudentBanner()}<div class="section-head"><div><div class="eyebrow">Ficha de treino</div><h1>Meu Treino</h1></div></div>${trainingSetupWarning()}
 ${plans.length?plans.map(plan=>{const days=planDays(plan.id);return `<div class="card"><div class="eyebrow">${esc(plan.objective||"Plano atual")}</div><h2>${esc(plan.title)}</h2><div class="training-day-list">${days.map(day=>{const items=dayExercises(day.id);return `<button class="training-day-card training-day-open" data-day="${day.id}"><span class="training-day-icon">✦</span><span><strong>${esc(day.title)}</strong><small>${items.length} exercício(s)</small></span><span class="activity-arrow">›</span></button>`}).join("")||`<p class="sub">Nenhum exercício prescrito nesta ficha.</p>`}</div></div>`}).join(""):`<div class="card"><div class="empty-state"><strong>Nenhum treino prescrito ainda</strong><span>A ficha ativa aparecerá aqui.</span></div></div>`}${coachExerciseImageEditor()}`;
}
function coachPlanCard(plan){
 const days=planDays(plan.id);
 return `<div class="card training-plan-card"><div class="training-plan-head"><div><div class="eyebrow">Ficha de treino</div><h2>${esc(plan.title)}</h2><p class="sub">${esc(plan.objective||"")}</p></div><button class="btn btn-danger training-plan-delete" data-plan="${plan.id}">Excluir ficha</button></div>
 <form class="trainingDayForm" data-plan="${plan.id}"><div class="row"><div class="field"><label>Novo treino</label><input name="title" placeholder="Ex.: Treino A — Peito e tríceps" required></div><div class="field"><label>Ordem</label><input name="position" type="number" value="${days.length+1}" min="0"></div></div><button class="btn btn-ghost btn-full">+ Acrescentar Treino A/B/C</button></form>
 ${days.map(day=>coachDayCard(day)).join("")||`<p class="sub">Ainda não há dias de treino nesta ficha.</p>`}</div>`;
}
function coachDayCard(day){
 const items=dayExercises(day.id);
 return `<section class="training-day-editor"><div class="training-day-editor-head"><button type="button" class="training-day-open" data-day="${day.id}"><strong>${esc(day.title)}</strong><small>${items.length} exercício(s) · visualizar ›</small></button><button class="mini-danger training-day-delete" data-day="${day.id}">Excluir</button></div>
 <form class="assignExerciseForm" data-day="${day.id}"><div class="field"><label>Acrescentar exercício</label><select name="exercise_id" required><option value="">Selecione...</option>${data.exercise_library.map(ex=>`<option value="${ex.id}">${esc(ex.name)}</option>`).join("")}</select></div><div class="training-mini-grid"><input name="sets" type="number" value="4" min="1" max="20" placeholder="Séries"><input name="reps_min" type="number" value="8" min="1" placeholder="Rep mín"><input name="reps_max" type="number" value="12" min="1" placeholder="Rep máx"><input name="rest_seconds" type="number" value="60" min="0" placeholder="Desc. s"></div><div class="field"><input name="notes" placeholder="Observação do exercício (opcional)"></div><button class="btn btn-primary btn-full">+ Acrescentar ao treino</button></form>
 <div class="assigned-list">${items.map(it=>{const ex=exById(it.exercise_id);return `<div class="assigned-row"><div><strong>${esc(ex?.name||"Exercício")}</strong><small>${it.sets} × ${it.reps_min||"—"}${it.reps_max?`–${it.reps_max}`:""} · ${it.rest_seconds||0}s</small></div><button class="mini-danger assigned-delete" data-assigned="${it.id}">Excluir</button></div>`}).join("")}</div></section>`;
}
function studentTrainingView(){
 const plans=data.training_plans.filter(x=>x.is_active!==false);
 return `${pageBack()}<div class="section-head"><div><div class="eyebrow">Prescrição do Coach</div><h1>Meu Treino</h1></div></div>${trainingSetupWarning()}
 ${studentAttendanceIntro()}
 ${plans.length?plans.map(plan=>{
  const days=planDays(plan.id);
  return `<div class="card"><div class="eyebrow">${esc(plan.objective||"Plano atual")}</div>
   <h2>${esc(plan.title)}</h2>
   <p class="sub">${esc(plan.notes||"Siga a prescrição e registre suas cargas a cada série.")}</p>
   <div class="training-day-list">${days.map(day=>{
    const items=dayExercises(day.id);
    const done=data.training_sessions.filter(s=>String(s.training_day_id)===String(day.id)&&s.finished_at).length;
    return `<div class="training-checkin-day">
     <button class="training-day-card training-day-open" data-day="${esc(day.id)}">
      <span class="training-day-icon">✦</span><span><strong>${esc(day.title)}</strong>
       <small>${items.length} exercício(s) · ${done} conclusão(ões)</small></span>
      <span class="activity-arrow">›</span>
     </button>
     ${studentCheckinToggle(day)}
    </div>`;
   }).join("")||`<p class="sub">Seu Coach ainda não adicionou os treinos.</p>`}</div>
  </div>`;
 }).join(""):`<div class="card"><div class="empty-state"><strong>Nenhum treino prescrito ainda</strong><span>Quando seu Coach publicar sua ficha, ela aparecerá aqui.</span></div></div>`}
 <div class="card"><button class="btn btn-ghost btn-full" data-go="workouts">Registrar outra atividade</button></div>`;
}
function activeSessionForDay(dayId){return data.training_sessions.find(s=>String(s.training_day_id)===String(dayId)&&!s.finished_at)||null}
function logsFor(sessionId,exerciseId){return data.training_set_logs.filter(x=>String(x.session_id)===String(sessionId)&&String(x.exercise_id)===String(exerciseId))}
function trainingDayView(){
 const day=data.training_days.find(x=>String(x.id)===String(selectedTrainingDayId));
 if(!day)return `${pageBack()}<div class="card"><div class="empty-state"><strong>Treino não encontrado</strong><span>Volte e abra o treino novamente.</span></div></div>`;
 const items=dayExercises(day.id);const session=activeSessionForDay(day.id);
 return `${pageBack()}${coachStudentBanner()}<div class="section-head"><div><div class="eyebrow">Treino prescrito</div><h1>${esc(day.title)}</h1></div></div>
 ${isCoach?`<div class="notice"><strong>Visualização do Coach</strong><br><span class="small">Você está vendo como este treino fica para o aluno.</span></div>`:`<div class="card attendance-day-detail">${studentCheckinToggle(day)}</div>`}
 ${!isCoach&&!session?`<div class="card"><p class="sub">Ao iniciar, suas cargas e repetições serão salvas online.</p><button class="btn btn-primary btn-full" id="startTraining" data-day="${day.id}">▶ Iniciar treino</button></div>`:""}
 ${session?`<div class="training-session-status"><span>Treino em andamento</span><strong>Iniciado ${new Date(session.started_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</strong></div>`:""}
 ${items.map((it,idx)=>trainingExerciseCard(it,idx,session)).join("")||`<div class="card"><p class="sub">Nenhum exercício foi adicionado a este treino.</p></div>`}
 ${session&&!isCoach?`<button class="btn btn-primary btn-full finish-training" data-session="${session.id}">✓ Finalizar treino</button>`:""}`;
}
function trainingExerciseCard(it,idx,session){
 const ex=exById(it.exercise_id)||{name:"Exercício"};
 const logs=session?logsFor(session.id,it.exercise_id):[];
 return `<div class="card training-exercise-card"><div class="exercise-number">${idx+1}</div><h2>${esc(ex.name)}</h2><p class="sub">${esc(ex.muscle_group||"")}</p>${exerciseGuide(ex)}${exerciseDemoPanel(ex)}<div class="prescription-strip"><span><small>Séries</small><strong>${it.sets}</strong></span><span><small>Repetições</small><strong>${it.reps_min||"—"}${it.reps_max?`–${it.reps_max}`:""}</strong></span><span><small>Descanso</small><strong>${it.rest_seconds||0}s</strong></span></div>${it.notes?`<p class="training-note">${esc(it.notes)}</p>`:""}
 ${session&&!isCoach?`<div class="set-log-list">${Array.from({length:it.sets},(_,i)=>{const setNo=i+1;const log=logs.find(x=>Number(x.set_number)===setNo);return `<div class="set-log-row ${log?.completed?"done":""}" data-session="${session.id}" data-exercise="${it.exercise_id}" data-set="${setNo}"><span class="set-number">${setNo}</span><input class="set-weight" type="number" step="0.5" min="0" placeholder="kg" value="${log?.weight_kg??""}"><input class="set-reps" type="number" min="0" placeholder="reps" value="${log?.reps??""}"><button class="set-save ${log?.completed?"done":""}" type="button">${log?.completed?"✓":"Salvar"}</button></div>`}).join("")}</div>`:""}</div>`;
}
async function addExercise(form){
 const f=new FormData(form);const o={name:String(f.get("name")||"").trim(),muscle_group:String(f.get("muscle_group")||"").trim()||null,instructions:String(f.get("instructions")||"").trim()||null,created_by:user.id};
 if(!o.name)return toast("Digite o nome do exercício.",true);
 const r=await supabase.from("exercise_library").insert(o).select().single();if(r.error)return toast("Erro ao cadastrar exercício: "+r.error.message,true);toast("Exercício acrescentado.");await loadTrainingData(selectedStudentId||user.id);render();
}
async function editExerciseVideo(id){
 const ex=exById(id);if(!ex)return;const url=prompt("Cole o novo link do vídeo (YouTube, MP4 ou WebM):",ex.video_url||"");if(url===null)return;
 const r=await supabase.from("exercise_library").update({video_url:String(url).trim()||null,updated_at:new Date().toISOString()}).eq("id",id);if(r.error)return toast("Erro ao atualizar vídeo: "+r.error.message,true);toast("Vídeo atualizado.");await loadTrainingData(selectedStudentId||user.id);render();
}
async function removeExerciseMedia(id,kind,button){
 if(!isCoach||!user?.id||!["image","video"].includes(kind)||button?.disabled)return;
 const ex=exById(id);if(!ex)return;
 const label=kind==="video"?"vídeo":"imagem";
 if(!confirm(`Remover ${label} de todas as versões deste exercício para todos os alunos que o utilizam? O exercício, as orientações e os treinos serão mantidos.`))return;
 const fields=kind==="video"?["video_url","male_video_url","female_video_url"]:["thumbnail_url","male_image_url","female_image_url"];
 const patch=Object.fromEntries(fields.map(key=>[key,null]));patch.updated_at=new Date().toISOString();
 if(button)button.disabled=true;
 try{
  const result=await supabase.from("exercise_library").update(patch).eq("id",id).select("id").maybeSingle();
  if(result.error||!result.data)throw new Error("Não foi possível remover a mídia. Verifique sua conexão e permissão de coach.");
  Object.assign(ex,patch);
  const y=window.scrollY;render();requestAnimationFrame(()=>window.scrollTo(0,y));
  toast(kind==="video"?"Vídeo removido do exercício.":"Imagem removida do exercício.");
 }catch(e){toast(e.message||"Falha ao remover mídia. Atualize a ficha antes de tentar novamente.",true)}
 finally{if(button)button.disabled=false}
}
async function removeExerciseVideo(id){return removeExerciseMedia(id,"video");}
async function deleteExercise(id){
 const inUse=data.training_day_exercises.some(x=>String(x.exercise_id)===String(id));
 if(inUse)return toast("Este exercício está em uma ficha. Exclua-o primeiro dos treinos em que foi prescrito.",true);
 if(!confirm("Excluir definitivamente este exercício da biblioteca?"))return;
 const r=await supabase.from("exercise_library").delete().eq("id",id);if(r.error)return toast("Erro ao excluir exercício: "+r.error.message,true);toast("Exercício excluído da biblioteca.");await loadTrainingData(selectedStudentId||user.id);render();
}
async function addTrainingPlan(form){const f=new FormData(form);const o={user_id:selectedStudentId,title:String(f.get("title")||"").trim(),objective:String(f.get("objective")||"").trim()||null,notes:String(f.get("notes")||"").trim()||null,created_by:user.id};if(!o.user_id||!o.title)return toast("Selecione o aluno e informe o nome da ficha.",true);const r=await supabase.from("training_plans").insert(o);if(r.error)return toast("Erro ao criar ficha: "+r.error.message,true);toast("Ficha criada.");await loadTrainingData(selectedStudentId);render();}
async function addTrainingDay(form){const f=new FormData(form);const o={plan_id:form.dataset.plan,title:String(f.get("title")||"").trim(),position:Number(f.get("position")||0)};if(!o.title)return;const r=await supabase.from("training_days").insert(o);if(r.error)return toast("Erro ao acrescentar treino: "+r.error.message,true);toast("Treino acrescentado.");await loadTrainingData(selectedStudentId);render();}
async function assignExercise(form){const f=new FormData(form);const exid=String(f.get("exercise_id")||"");if(!exid)return toast("Selecione um exercício.",true);const current=dayExercises(form.dataset.day);const o={training_day_id:form.dataset.day,exercise_id:exid,position:current.length+1,sets:Number(f.get("sets")||4),reps_min:Number(f.get("reps_min")||0)||null,reps_max:Number(f.get("reps_max")||0)||null,rest_seconds:Number(f.get("rest_seconds")||0)||null,notes:String(f.get("notes")||"").trim()||null};const r=await supabase.from("training_day_exercises").insert(o);if(r.error)return toast("Erro ao acrescentar exercício: "+r.error.message,true);toast("Exercício acrescentado ao treino.");await loadTrainingData(selectedStudentId);render();}
async function deleteAssigned(id){if(!confirm("Excluir este exercício deste treino?"))return;const r=await supabase.from("training_day_exercises").delete().eq("id",id);if(r.error)return toast(r.error.message,true);await loadTrainingData(selectedStudentId);render();}
async function deleteTrainingDay(id){if(!confirm("Excluir este treino e todos os exercícios dele?"))return;const r=await supabase.from("training_days").delete().eq("id",id);if(r.error)return toast(r.error.message,true);await loadTrainingData(selectedStudentId);render();}
async function deleteTrainingPlan(id){if(!confirm("Excluir esta ficha inteira? Os dias e exercícios prescritos nela também serão removidos."))return;const r=await supabase.from("training_plans").delete().eq("id",id);if(r.error)return toast(r.error.message,true);await loadTrainingData(selectedStudentId);render();}
async function startTraining(dayId){const r=await supabase.from("training_sessions").insert({user_id:user.id,training_day_id:dayId}).select().single();if(r.error)return toast("Não foi possível iniciar: "+r.error.message,true);toast("Treino iniciado. Bora! 👊");await loadTrainingData(user.id);render();}
async function saveTrainingSet(row){const sid=row.dataset.session,eid=row.dataset.exercise,setNo=Number(row.dataset.set);const weight=row.querySelector(".set-weight").value;const reps=row.querySelector(".set-reps").value;const o={session_id:sid,exercise_id:eid,set_number:setNo,weight_kg:weight===""?null:Number(weight),reps:reps===""?null:Number(reps),completed:true};const r=await supabase.from("training_set_logs").upsert(o,{onConflict:"session_id,exercise_id,set_number"}).select().single();if(r.error)return toast("Erro ao salvar série: "+r.error.message,true);row.classList.add("done");const b=row.querySelector(".set-save");b.classList.add("done");b.textContent="✓";await loadTrainingData(user.id);}
async function finishTraining(id){if(!confirm("Finalizar o treino de hoje?"))return;const r=await supabase.from("training_sessions").update({finished_at:new Date().toISOString()}).eq("id",id);if(r.error)return toast("Erro ao finalizar: "+r.error.message,true);toast("Treino finalizado e salvo. Excelente! 👊");await Promise.all([loadTrainingData(user.id),loadTrainingCheckins()]);route="training";render();}

function workouts(){return `${pageBack()}${coachStudentBanner()}<div class="section-head"><div><div class="eyebrow">Registro de atividade</div><h1>Treinos</h1></div></div>
<form id="workoutForm" class="card"><div class="eyebrow">Registro de treino</div><h2>Como foi seu treino hoje?</h2>${studentSelect()}
<div class="field"><label>Data</label><input type="date" name="workout_date" value="${today()}" required></div>
<div class="row"><div class="field"><label>Tipo</label><select name="workout_type"><option>Musculação</option><option>Corrida</option><option>Natação</option><option>Luta</option><option>Outro</option></select></div><div class="field"><label>Duração (min)</label><input type="number" name="duration_minutes" value="0"></div></div>
<div class="row"><div class="field"><label>Grupo muscular</label><select name="muscle_group"><option>Peito e tríceps</option><option>Costas e bíceps</option><option>Pernas</option><option>Ombros</option><option>Corpo inteiro</option></select></div><div class="field"><label>Intensidade</label><select name="intensity"><option>Leve</option><option selected>Moderada</option><option>Alta</option></select></div></div>
<div class="field"><label>Calorias gastas</label><input type="number" name="calories" value="0"></div><div class="field"><label>Anotações</label><textarea name="notes"></textarea></div>
<button class="btn btn-primary btn-full">Salvar treino</button></form><div class="card"><h2>Histórico</h2>${history(data.workouts,"workouts","workout_date","duration_minutes","min","workout_type")}</div>`}

function hormones(){return `${pageBack()}${coachStudentBanner()}<div class="section-head"><div><div class="eyebrow">Acompanhamento</div><h1>Uso hormonal</h1></div></div>
<form id="hormoneForm" class="card"><div class="eyebrow">Acompanhamento semanal</div><h2>Registrar uso hormonal</h2><p class="sub">Registre apenas o que foi prescrito e acompanhado por profissional habilitado.</p><div class="notice"><strong>Acompanhamento médico</strong><br><span class="small">Não altere substância, quantidade ou frequência por conta própria.</span></div>${studentSelect()}
<div class="row"><div class="field"><label>Nome conforme prescrição</label><input name="hormone_name"></div><div class="field"><label>Quantidade</label><input name="amount" type="number" step="0.1"></div></div>
<div class="row"><div class="field"><label>Unidade</label><select name="unit"><option>mg</option><option>mL</option><option>UI</option></select></div><div class="field"><label>Frequência</label><select name="frequency"><option>1 vez por semana</option><option>2 vezes por semana</option><option>3 vezes por semana</option><option>Conforme prescrição</option></select></div></div>
<div class="row"><div class="field"><label>Dia/período</label><input name="period"></div><div class="field"><label>Data de início</label><input type="date" name="start_date" value="${today()}"></div></div>
<div class="field"><label>Observações</label><textarea name="notes"></textarea></div><button class="btn btn-primary btn-full">Salvar registro semanal</button></form>
<div class="card"><h2>Histórico</h2>${history(data.hormone_logs,"hormone_logs","start_date","amount","","hormone_name")}</div>`}

function profileView(){return `${pageBack()}<div class="section-head"><div><div class="eyebrow">Configurações do aluno</div><h1>Meu perfil</h1></div></div>
<form id="profileForm" class="card"><div class="eyebrow">Dados pessoais</div><h2>Seu cadastro</h2>
<div class="field"><label>Nome</label><input name="full_name" value="${esc(profile.full_name||"")}" required></div>
<div class="field"><label>Objetivo</label><select name="goal">${["Hipertrofia","Emagrecimento","Condicionamento","Saúde"].map(x=>`<option ${profile.goal===x?"selected":""}>${x}</option>`).join("")}</select></div>
<div class="row"><div class="field"><label>Idade</label><input type="number" name="age" value="${esc(profile.age||"")}"></div><div class="field"><label>Altura (cm)</label><input type="number" step="0.1" name="height_cm" value="${esc(profile.height_cm||"")}"></div></div>
<div class="field"><label>Sexo (opcional)</label><select name="gender"><option value="" ${!profile.gender?"selected":""}>Prefiro não informar</option><option value="male" ${profile.gender==="male"?"selected":""}>Masculino</option><option value="female" ${profile.gender==="female"?"selected":""}>Feminino</option></select><small class="sub">Quando informado, ajuda a escolher automaticamente a demonstração inicial.</small></div>
<div class="field"><label>Como você prefere ver os exercícios?</label><select name="demonstration_preference"><option value="">Sem preferência</option><option value="male" ${(profile.demonstration_preference||user?.user_metadata?.demonstration_preference)==="male"?"selected":""}>Com homem</option><option value="female" ${(profile.demonstration_preference||user?.user_metadata?.demonstration_preference)==="female"?"selected":""}>Com mulher</option></select><small class="sub">Esta escolha controla apenas as demonstrações visuais dos treinos e pode ser alterada a qualquer momento.</small></div>
<button class="btn btn-primary btn-full">Salvar configurações</button><p class="small">Os dados ficam salvos online na sua conta.</p></form>
<div class="card photo-cta"><div class="eyebrow">Fotos de evolução</div><h2>Seu acompanhamento visual</h2><p class="sub">Registre fotos de frente, lado e costas e acompanhe seu antes e depois.</p><button type="button" class="btn btn-primary btn-full" data-go="photos">Abrir Fotos de Evolução</button></div>`}

function coach(){return `${pageBack()}${coachStudentBanner()}<div class="section-head"><div><div class="eyebrow">Acesso profissional</div><h1>Avaliação profissional</h1></div></div>
<div class="card"><div class="eyebrow">Alunos</div><h2>Acompanhamento</h2>${studentList()}</div>
<form id="skinfoldForm" class="card"><div class="eyebrow">Avaliação por dobras cutâneas</div><h2>Composição corporal</h2>${studentSelect()}
<div class="field"><label>Data</label><input type="date" name="assessment_date" value="${today()}"></div>${pair("Tríceps (mm)","triceps","Subescapular (mm)","subscapular")}${pair("Peitoral (mm)","chest","Axilar média (mm)","midaxillary")}${pair("Suprailíaca (mm)","suprailiac","Abdominal (mm)","abdominal")}
<div class="field"><label>Coxa (mm)</label><input type="number" step="0.1" name="thigh" value="0"></div><div class="field"><label>Protocolo</label><select name="protocol"><option>Jackson & Pollock — 7 dobras</option></select></div>
<button class="btn btn-primary btn-full">Salvar avaliação profissional</button></form>
<div class="card"><div class="eyebrow">Avaliações profissionais</div><h2>${data.skinfolds.length} registros salvos</h2>${history(data.skinfolds,"skinfolds","assessment_date","protocol","","protocol")}</div>`}

function obj(form,fields){let f=new FormData(form),o={};fields.forEach(k=>o[k]=f.get(k)===""?null:f.get(k));return o}
async function insert(table,form,fields){
 let o=obj(form,fields);o.user_id=isCoach?new FormData(form).get("user_id"):user.id;
 if(!o.user_id)return toast("Selecione um aluno.",true);

 const btn=form.querySelector('button[type="submit"],button:not([type])');
 if(btn){btn.disabled=true;btn.dataset.originalText=btn.textContent;btn.textContent="Salvando online...";}

 let r=await supabase.from(table).insert(o).select("*").single();

 if(btn){btn.disabled=false;btn.textContent=btn.dataset.originalText||"Salvar";}

 if(r.error)return toast("Não foi possível salvar: "+r.error.message,true);

 toast("Salvo online com sucesso.");
 await loadTable(table,o.user_id);
 render();

 // abre o registro recém salvo para o usuário confirmar todos os campos
 const idx=data[table].findIndex(x=>x.id&&r.data?.id&&x.id===r.data.id);
 if(idx>=0)setTimeout(()=>openRecordDetail(table,idx),120);
}
const STUDENT_ROUTES=new Set(["student","training","trainingDay","food","measures","photos","workouts","hormones"]);
function navigationSnapshot(){
 if(!user||accountInactive||(!isCoach&&(accessStatusUnknown||studentSessionPaused)))return null;
 return {owner:user.id+":"+(isCoach?"coach":"student"),screen:{
  route,studentId:isCoach&&STUDENT_ROUTES.has(route)?selectedStudentId:null,
  dayId:route==="trainingDay"?selectedTrainingDayId:null
 }};
}
async function restoreNavigationScreen(screen){
 if(!navigationSnapshot())return;
 const allowed=isCoach?["home","extras","coach","student","training","trainingDay","food","measures","photos","workouts","hormones","profile","mediaLibrary","presential","clinical"]:["home","extras","training","trainingDay","food","measures","photos","workouts","hormones","profile"];
 const next=allowed.includes(screen?.route)?screen.route:"home";
 if(["home","extras"].includes(route)&&["home","extras"].includes(next)&&route!==next)dashboardTransition=next==="extras"?"dashboard-slide-left":"dashboard-slide-right";
 document.querySelectorAll("dialog[open]").forEach(d=>d.dispatchEvent(new Event("cancel",{cancelable:true})));
 document.querySelectorAll(".record-overlay,.photo-viewer-overlay").forEach(el=>el.remove());
 document.body.classList.remove("photo-viewer-open");
 document.querySelectorAll("video,audio").forEach(v=>v.pause());
 if(isCoach&&STUDENT_ROUTES.has(next)&&screen.studentId&&selectedStudentId!==screen.studentId){
  if(!data.students.some(s=>s.user_id===screen.studentId)){route="home";selectedTrainingDayId=null;appNavigation.replace({route:"home",studentId:null,dayId:null});render();return;}
  await chooseStudent(screen.studentId,next,next==="trainingDay"?screen.dayId:null);
  return;
 }
 route=next;selectedTrainingDayId=next==="trainingDay"?screen.dayId:null;
 render();
}
const appNavigation=createAppNavigation({window,read:navigationSnapshot,restore:restoreNavigationScreen});
const mealImageEditor=createMealImageEditor({
 db:supabase,authorized:()=>isCoach?user?.id:null,
 getMeal:id=>data.diet_plan_meals.find(m=>String(m.id)===String(id)),
 onSaved:picture=>{
  const meal=data.diet_plan_meals.find(m=>m.id===picture.meal_id);
  if(meal){meal.image_overrides={...meal.image_overrides,[picture.block_index]:picture.object_path};}
  if(meal&&route==="food"){
   const y=window.scrollY;render();requestAnimationFrame(()=>window.scrollTo(0,y));
  }
 },notify:toast
});
const exerciseMediaHold=createMediaHold({selector:"[data-exercise-hold]",authorized:()=>isCoach&&user?.id,onHold:openExerciseMediaMenu});
function bindRoute(){
 $$(".student-avatar-trigger").forEach(b=>b.onclick=()=>b.closest(".student-row").querySelector(".student-admin-dialog").showModal());
 $$(".student-admin-close").forEach(b=>b.onclick=()=>b.closest("dialog").close());
 $$(".student-admin-dialog").forEach(d=>d.onclick=e=>{if(e.target===d)d.close();});
 closeExerciseMediaMenu();
 exerciseMediaHold.mount(document);
 mealImageEditor.mount(document);
 if(isCoach)bindPaymentSwitches();
 if(isCoach){loadDeviceRequests();const refresh=$("#device-requests-refresh");if(refresh)refresh.onclick=loadDeviceRequests;}
 $$("[data-go]").forEach(b=>b.onclick=()=>{route=b.dataset.go;render()});
 $$(".student-open").forEach(b=>b.onclick=()=>chooseStudent(b.dataset.student,b.dataset.next||"student"));
 $$(".student-select").forEach(s=>s.onchange=()=>chooseStudent(s.value,route));
 $$("[data-back]").forEach(b=>b.onclick=goBack);
 $$(".student-delete").forEach(b=>b.onclick=e=>{e.stopPropagation();deleteStudent(b.dataset.student)});
 document.querySelectorAll(".student-access-link").forEach(b=>b.onclick=e=>{e.stopPropagation();copyStudentAccessLink(b.dataset.student,b)});
 document.querySelectorAll(".student-suspend").forEach(b=>b.onclick=e=>{e.stopPropagation();toggleStudentSuspension(b.dataset.student,b.dataset.suspend==="1")});
 document.querySelectorAll(".student-protocol-toggle").forEach(b=>b.onclick=async(e)=>{e.stopPropagation();const id=b.dataset.student,enabled=!protocolNoticeIds.has(id);let phone="";if(enabled){const input=prompt("WhatsApp do coach com DDI e DDD:",localStorage.getItem("protocolCoachPhone")||"55");if(input===null)return;phone=input.replace(/\D/g,"");if(!/^[1-9][0-9]{9,14}$/.test(phone))return toast("Número inválido.",true);}b.disabled=true;try{const result=await supabase.rpc("set_student_protocol_contact",{target_user_id:id,show_notice:enabled,contact_phone:phone||null});if(result.error)throw result.error;if(enabled){protocolNoticeIds.add(id);localStorage.setItem("protocolCoachPhone",phone);}else protocolNoticeIds.delete(id);b.setAttribute("aria-checked",String(enabled));b.textContent=enabled?"🟡 Protocolo: aviso ativo":"⚪ Protocolo: solicitar contato";toast(enabled?"Aviso de protocolo ativado.":"Aviso de protocolo retirado.");}catch(e){toast("Não foi possível alterar: "+e.message,true);}finally{b.disabled=false;}});
 document.querySelectorAll(".student-payment-toggle").forEach(b=>b.onclick=e=>{e.stopPropagation();toggleStudentPaymentNotice(b.dataset.student,b.dataset.show==="1")});
$$(".record-open").forEach(b=>b.onclick=()=>openRecordDetail(b.dataset.table,b.dataset.index));
 $$(".photo-delete").forEach(b=>b.onclick=()=>deleteProgressPhoto(b.dataset.photoId,b.dataset.photoPath));
 $$(".photo-open").forEach(b=>b.onclick=e=>{
   e.preventDefault();
   e.stopPropagation();
   openPhotoViewerById(b.dataset.photoId);
 });


 document.querySelectorAll(".exercise-demo-switch").forEach(b=>b.onclick=()=>{
  const wrap=b.closest(".exercise-demo");
  const ex=wrap?exById(wrap.dataset.exercise):null;
  if(!wrap||!ex)return;
  const gender=b.dataset.gender==="female"?"female":"male";
  demoGenderOverrides.set(String(ex.id),gender);
  wrap.querySelectorAll(".exercise-demo-switch").forEach(btn=>{
    const selected=btn.dataset.gender===gender;
    btn.classList.toggle("active",selected);
    btn.setAttribute("aria-pressed",String(selected));
  });
  const slot=wrap.querySelector(".exercise-media-slot");
  if(slot){slot.innerHTML=exerciseMediaBlock(ex,gender);bindExerciseImageFallbacks(slot);bindExerciseVideos(slot);}
 });

 document.querySelectorAll(".exercise-image-form").forEach(f=>f.onsubmit=e=>{e.preventDefault();editExerciseImage(f)});
 bindExerciseImageFallbacks();
 bindExerciseVideos();
 if($("#exerciseForm"))$("#exerciseForm").onsubmit=e=>{e.preventDefault();addExercise(e.currentTarget)};
 $$(".exercise-delete").forEach(b=>b.onclick=()=>deleteExercise(b.dataset.exercise));
 if($("#trainingPlanForm"))$("#trainingPlanForm").onsubmit=e=>{e.preventDefault();addTrainingPlan(e.currentTarget)};
 $$(".trainingDayForm").forEach(f=>f.onsubmit=e=>{e.preventDefault();addTrainingDay(f)});
 $$(".assignExerciseForm").forEach(f=>f.onsubmit=e=>{e.preventDefault();assignExercise(f)});
 $$(".assigned-delete").forEach(b=>b.onclick=()=>deleteAssigned(b.dataset.assigned));
 $$(".training-day-delete").forEach(b=>b.onclick=()=>deleteTrainingDay(b.dataset.day));
 $$(".training-plan-delete").forEach(b=>b.onclick=()=>deleteTrainingPlan(b.dataset.plan));
 $$(".training-day-open").forEach(b=>b.onclick=()=>{selectedTrainingDayId=b.dataset.day;route="trainingDay";render()});
 if($("#startTraining"))$("#startTraining").onclick=()=>startTraining($("#startTraining").dataset.day);
 $$(".set-save").forEach(b=>b.onclick=()=>saveTrainingSet(b.closest(".set-log-row")));
 $$(".finish-training").forEach(b=>b.onclick=()=>finishTraining(b.dataset.session));
 $$(".training-check-toggle").forEach(b=>b.onclick=()=>toggleTrainingCheckin(b));
 $$(".attendance-refresh").forEach(b=>b.onclick=()=>refreshAttendance(true));
 const studentSearch=$("#studentSearch");
 if(studentSearch){
   studentSearch.oninput=()=>{
     const q=studentSearch.value.trim().toLowerCase();
     $$("#studentList .student-row").forEach(row=>{
       row.hidden=!!q&&!String(row.dataset.studentName||"").includes(q);
     });
   };
 }
 if($("#photoForm")){
   bindPhotoPreviews();
   $("#photoForm").onsubmit=e=>e.preventDefault();
 }
 if($("#measureForm"))$("#measureForm").onsubmit=e=>{e.preventDefault();insert("measurements",e.currentTarget,["assessment_date","weight","waist","hip","glute","chest","arm_right","arm_left","forearm_right","forearm_left","thigh_right","thigh_left","calf_right","calf_left"])};
 if($("#mealForm"))$("#mealForm").onsubmit=e=>{e.preventDefault();insert("meals",e.currentTarget,["meal_date","meal_type","description","calories","protein","carbs","fat"])};
 if($("#workoutForm"))$("#workoutForm").onsubmit=e=>{e.preventDefault();insert("workouts",e.currentTarget,["workout_date","workout_type","duration_minutes","muscle_group","intensity","calories","notes"])};
 if($("#hormoneForm"))$("#hormoneForm").onsubmit=e=>{e.preventDefault();insert("hormone_logs",e.currentTarget,["start_date","hormone_name","amount","unit","frequency","period","notes"])};
 if($("#skinfoldForm"))$("#skinfoldForm").onsubmit=e=>{e.preventDefault();insert("skinfolds",e.currentTarget,["assessment_date","triceps","subscapular","chest","midaxillary","suprailiac","abdominal","thigh","protocol"])};
 if($("#coachDemoPreference"))$("#coachDemoPreference").onsubmit=async e=>{
  e.preventDefault();
  if(!isCoach||!selectedStudentId)return;
  const form=e.currentTarget;
  const dataForm=new FormData(form);
  const value=String(dataForm.get("demonstration_preference")||"");
  const gender=String(dataForm.get("gender")||"");
  if((value&&value!=="male"&&value!=="female")||(gender&&gender!=="male"&&gender!=="female"))return;
  const btn=form.querySelector('button[type="submit"]');
  if(btn)btn.disabled=true;
  try{
   const result=await supabase.from("profiles").update({gender:gender||null,demonstration_preference:value||null,updated_at:new Date().toISOString()}).eq("user_id",selectedStudentId).select("user_id,gender,demonstration_preference").maybeSingle();
   if(result.error||!result.data)return toast("Não foi possível salvar a preferência.",true);
   if(selectedStudentProfile){selectedStudentProfile.gender=result.data.gender;selectedStudentProfile.demonstration_preference=result.data.demonstration_preference;}
   const target=data.students.find(x=>x.user_id===selectedStudentId);
   if(target){target.gender=result.data.gender;target.demonstration_preference=result.data.demonstration_preference;}
   toast("Preferência do aluno salva.");render();
  }catch(_){toast("Não foi possível atualizar a preferência.",true)}
  finally{if(btn)btn.disabled=false}
 };
 if($("#profileForm"))$("#profileForm").onsubmit=async e=>{e.preventDefault();let o=obj(e.currentTarget,["full_name","goal","age","height_cm","gender","demonstration_preference"]);o.updated_at=new Date().toISOString();let r=await supabase.from("profiles").update(o).eq("user_id",user.id).select().single();if(r.error)return toast("Erro ao salvar: "+r.error.message,true);profile=r.data;toast("Configurações salvas online.");render()};
}
// Atualiza o painel quando o coach volta ao aplicativo ou mantém a tela aberta.
// O checklist permanece no banco e também pode ser atualizado pelo botão manual.
setInterval(()=>{
 if(isCoach&&user&&route==="home"&&!document.hidden)refreshAttendance(false);
},60000);
document.addEventListener("visibilitychange",()=>{
 if(document.visibilityState==="visible"&&isCoach&&user&&route==="home")refreshAttendance(false);
});

function drawChart(){
 let cv=$("#chart");if(!cv)return;let a=[...data.measurements].slice(0,10).reverse(),dpr=devicePixelRatio||1,w=cv.clientWidth||320,h=180;cv.width=w*dpr;cv.height=h*dpr;let c=cv.getContext("2d");c.scale(dpr,dpr);c.strokeStyle="#333530";for(let i=1;i<5;i++){c.beginPath();c.moveTo(0,i*h/5);c.lineTo(w,i*h/5);c.stroke()}if(a.length<2){c.fillStyle="#a8aaa6";c.font="13px sans-serif";c.fillText("Salve 2 avaliações para ver sua evolução.",12,90);return}let vals=a.map(x=>n(x.weight)),mn=Math.min(...vals)-1,mx=Math.max(...vals)+1;c.strokeStyle="#ff6d66";c.lineWidth=3;c.beginPath();a.forEach((x,i)=>{let px=12+i*(w-24)/(a.length-1),py=h-18-((n(x.weight)-mn)/(mx-mn))*(h-36);i?c.lineTo(px,py):c.moveTo(px,py)});c.stroke()
}
let studentAccessRefreshBusy=false;
async function refreshStudentAccess(){
 if(studentAccessRefreshBusy||!user||isCoach||recoveryMode||document.hidden)return;
 studentAccessRefreshBusy=true;
 const accessUserId=user.id;
 try{
  const [p,a]=await Promise.all([
   supabase.from("profiles").select("is_active").eq("user_id",user.id).maybeSingle(),
   supabase.from("student_access_controls").select("is_suspended,payment_notice_enabled,protocol_notice_enabled,protocol_contact_phone").eq("user_id",user.id).maybeSingle()
  ]);
  if(user?.id!==accessUserId)return;
  if(p.error||a.error)throw Error("Não foi possível verificar o acesso.");
  const wasUnknown=accessStatusUnknown;accessStatusUnknown=false;
  const nextSuspended=a.data?.is_suspended===true;
  const nextPaymentNotice=a.data?.payment_notice_enabled===true;
 const nextProtocol=a.data?.protocol_notice_enabled===true,nextPhone=a.data?.protocol_contact_phone||"";
  const nextInactive=!p.data||p.data.is_active!==true||nextSuspended;
  if(wasUnknown || nextInactive!==accountInactive || nextSuspended!==accountSuspended || nextPaymentNotice!==paymentNoticeEnabled || nextProtocol!==protocolNoticeEnabled || nextPhone!==protocolPhone){
 protocolNoticeEnabled=nextProtocol;protocolPhone=nextPhone;
   const wasInactive=accountInactive;
   if(nextPaymentNotice!==paymentNoticeEnabled)paymentNoticeDismissed=false;
   accountSuspended=nextSuspended;
   accountInactive=nextInactive;
   paymentNoticeEnabled=nextPaymentNotice;
   if(nextInactive){
    document.querySelectorAll(".record-overlay,.photo-viewer-overlay").forEach(x=>x.remove());
    for(const key of Object.keys(data))if(Array.isArray(data[key]))data[key]=[];
   }
   if((wasInactive||wasUnknown)&&!nextInactive)await hydrate();
   render();
  }
 }catch(e){if(user?.id===accessUserId){accessStatusUnknown=true;render();}}
 finally{studentAccessRefreshBusy=false}
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshStudentAccess()});
window.addEventListener("focus",()=>refreshStudentAccess());
setInterval(refreshStudentAccess,5000);
setInterval(()=>{if(!document.hidden){pollDeviceAccess();if(isCoach)loadDeviceRequests();}},10000);
window.addEventListener("offline",()=>{if(user&&!isCoach){accessStatusUnknown=true;render();}});
window.addEventListener("online",()=>{refreshStudentAccess();pollDeviceAccess();});
// Refresh only demonstrations, preserving the student's workout inputs and running videos.
let exerciseMediaRefreshBusy=false;
async function refreshExerciseMedia(){
 if(exerciseMediaRefreshBusy||!user||accountInactive||document.hidden)return;
 const accountId=user.id;
 const visibleIds=[...new Set([...document.querySelectorAll(".exercise-demo")].map(el=>el.dataset.exercise))];
 if(!visibleIds.length)return;
 exerciseMediaRefreshBusy=true;
 try{
  const result=await supabase.from("exercise_library").select("*").in("id",visibleIds);
  if(result.error||user?.id!==accountId)return;
  for(const updated of result.data||[]){
   const old=exById(updated.id);if(!old)continue;
   const changed=["thumbnail_url","video_url","male_image_url","female_image_url","male_video_url","female_video_url"].some(k=>old[k]!==updated[k]);
   if(!changed)continue;
   const panels=[...document.querySelectorAll(".exercise-demo")].filter(el=>el.dataset.exercise===updated.id);
   if(panels.some(panel=>[...panel.querySelectorAll("video")].some(video=>!video.paused)))continue;
   Object.assign(old,updated);
   panels.forEach(panel=>{const slot=panel.querySelector(".exercise-media-slot");if(slot){slot.innerHTML=exerciseMediaBlock(old,selectedDemoGender(old));bindExerciseImageFallbacks(slot);bindExerciseVideos(slot);}});
  }
 }catch(_){}finally{exerciseMediaRefreshBusy=false;}
}
setInterval(refreshExerciseMedia,15000);
window.addEventListener("focus",refreshExerciseMedia);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshExerciseMedia();});

init();
