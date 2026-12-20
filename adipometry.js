// One shared history for the coach, student and linked presential assessment.
export const PROTOCOLS = {3:"Jackson & Pollock — 3 dobras",7:"Jackson & Pollock — 7 dobras"};
export const FOLDS = {chest:"Peitoral",midaxillary:"Axilar média",triceps:"Tríceps",subscapular:"Subescapular",suprailiac:"Suprailíaca",abdominal:"Abdominal",thigh:"Coxa"};
const keys=Object.keys(FOLDS);
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num=x=>x==null||x===""?NaN:Number(x);
const fmt=(x,d=2)=>Number.isFinite(num(x))?num(x).toLocaleString("pt-BR",{minimumFractionDigits:0,maximumFractionDigits:d}):"—";
const date=x=>x?String(x).slice(0,10).split("-").reverse().join("/"):"—";
const today=()=>{const d=new Date(),p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())};
export function foldKeys(protocol,gender){
 if(protocol===PROTOCOLS[7])return keys;
 if(protocol===PROTOCOLS[3])return gender==="male"?["chest","abdominal","thigh"]:gender==="female"?["triceps","suprailiac","thigh"]:[];
 return [];
}
export function calculate(v){
 const g=v.assessment_gender,age=num(v.assessment_age),weight=num(v.assessment_weight);
 if(!["male","female"].includes(g)||!Number.isInteger(age)||age<18||age>(g==="male"?61:55)||!Number.isFinite(weight)||weight<1||weight>500)throw Error("Informe peso, sexo de referência e idade dentro da faixa do método (homens 18–61; mulheres 18–55).");
 const sites=foldKeys(v.protocol,g),values=sites.map(k=>num(v[k]));
 if(!sites.length||values.some(n=>!Number.isFinite(n)||n<0.1||n>100))throw Error("Preencha todas as dobras do protocolo (0,1 a 100 mm).");
 const s=values.reduce((a,b)=>a+b,0);
 const [a,b,c,d]=v.protocol===PROTOCOLS[7]?(g==="male"?[1.112,.00043499,.00000055,.00028826]:[1.097,.00046971,.00000056,.00012828]):(g==="male"?[1.10938,.0008267,.0000016,.0002574]:[1.0994921,.0009929,.0000023,.0001392]);
 const density=a-b*s+c*s*s-d*age,fat=495/density-450;
 if(s>=b/(2*c)||density<=0||!(fat>0&&fat<100))throw Error("Resultado fora da faixa de cálculo. Confira as medidas.");
 const mass=weight*fat/100;
 return {sum_mm:s,body_fat_pct:fat,fat_mass_kg:mass,fat_free_mass_kg:weight-mass};
}
const metric=(label,value,unit)=>`<div class="ad-metric"><span>${label}</span><strong>${fmt(value)}${value==null?"":" "+unit}</strong></div>`;
function metrics(v){return `<div class="ad-grid">${metric("Gordura estimada",v.body_fat_pct,"%")}${metric("Massa gorda",v.fat_mass_kg,"kg")}${metric("Massa livre de gordura",v.fat_free_mass_kg,"kg")}${metric("Soma das dobras",v.sum_mm,"mm")}</div>`;}
function history(rows,editable){
 if(!rows.length)return '<p class="ad-muted">Nenhuma avaliação por adipômetro registrada.</p>';
 return rows.map((r,i)=>{
  // Compare only the same equation, with a strictly older assessment date.
  const prev=rows.slice(i+1).find(p=>p.assessment_date<r.assessment_date&&p.protocol===r.protocol&&p.assessment_gender===r.assessment_gender&&p.body_fat_pct!=null&&r.body_fat_pct!=null);
  const change=prev?num(r.body_fat_pct)-num(prev.body_fat_pct):null;
  const shown=r.assessment_gender?foldKeys(r.protocol,r.assessment_gender):keys.filter(k=>r[k]!=null);
  return `<details class="ad-history" ${i===0?"open":""}><summary><strong>${esc(date(r.assessment_date))}</strong> · ${r.body_fat_pct!=null?fmt(r.body_fat_pct)+"% de gordura estimada":"Dobras registradas"} <span class="ad-muted">${esc(r.protocol||"Protocolo não informado")}</span></summary>
  ${r.body_fat_pct!=null?metrics(r):'<p class="ad-muted">Registro anterior sem cálculo. Nenhum valor foi estimado retroativamente.</p>'}
  ${change!=null?`<p class="ad-muted">Variação desde ${esc(date(prev.assessment_date))} (mesma equação): ${change>0?"+":""}${fmt(change)} p.p.</p>`:""}
  <div class="ad-grid">${metric("Peso na avaliação",r.assessment_weight,"kg")}${metric("Idade na avaliação",r.assessment_age,"anos")}${shown.map(k=>metric(FOLDS[k],r[k],"mm")).join("")}</div>
  ${r.assessment_gender?`<p class="ad-muted">Equação: ${r.assessment_gender==="male"?"masculina":"feminina"}</p>`:""}
  ${editable?`<button type="button" class="ad-secondary" data-ad-edit="${esc(r.id)}">Corrigir avaliação</button>`:""}</details>`;
 }).join("");
}
function field(label,name,type,value,attrs=""){return `<label class="ad-field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;}
export function mountAdipometry(root,{db,student,editable=false,defaults={},notify=()=>{},active=()=>true,onSaved=()=>{}}){
 if(!root||!student?.user_id)return;
 const target=student.user_id;
 let rows=[],record=null,loading=false,refreshVersion=0;
 const live=()=>root.isConnected&&active();
 const q=s=>root.querySelector(s);
 const valid=()=>live()&&student.user_id===target;
 const seed=()=>({assessment_date:today(),assessment_age:defaults.age||student.age||"",assessment_gender:defaults.gender||student.gender||"",assessment_weight:defaults.weight??"",protocol:PROTOCOLS[7]});
 function formHtml(v){
  return `<form class="ad-form" data-ad-form><h3>${record?"Corrigir avaliação":"Nova avaliação"}</h3><div class="ad-grid">
  ${field("Data da avaliação","assessment_date","date",v.assessment_date,"required")}
  ${field("Peso na avaliação (kg)","assessment_weight","number",v.assessment_weight,'required min="1" max="500" step="0.01"')}
  ${field("Idade na avaliação (anos)","assessment_age","number",v.assessment_age,'required min="18" max="61" step="1"')}
  <label class="ad-field"><span>Sexo de referência da equação</span><select name="assessment_gender" required><option value="">Selecione</option><option value="male" ${v.assessment_gender==="male"?"selected":""}>Masculino</option><option value="female" ${v.assessment_gender==="female"?"selected":""}>Feminino</option></select></label>
  <label class="ad-field"><span>Protocolo Jackson &amp; Pollock</span><select name="protocol" required><option value="${esc(PROTOCOLS[7])}" ${v.protocol!==PROTOCOLS[3]?"selected":""}>7 dobras</option><option value="${esc(PROTOCOLS[3])}" ${v.protocol===PROTOCOLS[3]?"selected":""}>3 dobras</option></select></label>
  </div><p class="ad-muted">Medidas em milímetros. Faixa etária dos estudos: homens 18–61 e mulheres 18–55. Resultados estimados, não diagnósticos.</p>
  <div class="ad-grid" data-ad-folds>${keys.map(k=>field(FOLDS[k]+" (mm)",k,"number",v[k]??"",'min="0.1" max="100" step="0.1"')).join("")}</div>
  <div data-ad-preview aria-live="polite"></div><div class="ad-actions"><button type="submit" class="ad-primary">Salvar avaliação</button>${record?'<button type="button" class="ad-secondary" data-ad-cancel>Cancelar correção</button>':""}</div></form>`;
 }
 function draw(){
  if(!valid())return;
  root.innerHTML=`<section class="ad-panel"><h2>Adipometria • Dobras cutâneas</h2><p class="ad-muted">${esc(student.full_name||"Aluno")} · Histórico compartilhado com o coach</p>${editable?formHtml(record?{...seed(),...Object.fromEntries(Object.entries(record).filter(([,v])=>v!=null))}:seed()):""}<div class="ad-history-head"><h3>Histórico de avaliações</h3><button type="button" class="ad-secondary" data-ad-refresh>Atualizar</button></div><div data-ad-history>${history(rows,editable)}</div></section>`;
  bind();
 }
 function bind(){
  if(q("[data-ad-refresh]"))q("[data-ad-refresh]").onclick=()=>refresh(false);
  const form=q("[data-ad-form]");
  if(form){
   const read=()=>Object.fromEntries(new FormData(form).entries());
   const preview=()=>{
    const sites=foldKeys(form.elements.protocol.value,form.elements.assessment_gender.value);
    keys.forEach(k=>{const input=form.elements[k],show=sites.includes(k);input.closest("label").hidden=!show;input.disabled=!show;input.required=show;});
    const box=q("[data-ad-preview]");
    try{box.innerHTML=metrics(calculate(read()));}catch(e){box.innerHTML='<p class="ad-muted">'+esc(e.message)+'</p>';}
   };
   form.oninput=preview; form.onchange=preview; preview();
   if(q("[data-ad-cancel]"))q("[data-ad-cancel]").onclick=()=>{record=null;draw()};
   form.onsubmit=async e=>{
    e.preventDefault();if(loading||!valid())return;
    const v=read();try{calculate(v);}catch(err){notify(err.message,true);return;}
    const sites=foldKeys(v.protocol,v.assessment_gender);
    const payload={user_id:target,assessment_date:v.assessment_date,protocol:v.protocol,assessment_age:num(v.assessment_age),assessment_gender:v.assessment_gender,assessment_weight:num(v.assessment_weight)};
    keys.forEach(k=>payload[k]=sites.includes(k)?num(v[k]):null);
    const id=record?.id;++refreshVersion;loading=true;const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="Salvando...";
    try{
     const result=id?await db.from("skinfolds").update(payload).eq("id",id).eq("user_id",target).select("*").single():await db.from("skinfolds").insert(payload).select("*").single();
     if(result.error||!result.data)throw result.error||Error("O registro não foi confirmado.");
     record=null;if(valid()){rows=[result.data,...rows.filter(x=>x.id!==result.data.id)].sort((a,b)=>String(b.assessment_date).localeCompare(String(a.assessment_date))||String(b.created_at).localeCompare(String(a.created_at)));draw();notify("Avaliação salva e sincronizada.");Promise.resolve(onSaved()).catch(()=>{});}
    }catch(err){if(valid())notify("Não foi possível salvar: "+err.message,true);}
    finally{loading=false;if(button.isConnected){button.disabled=false;button.textContent="Salvar avaliação";}}
   };
  }
  bindEdits();
 }
 function bindEdits(){
  root.querySelectorAll("[data-ad-edit]").forEach(b=>b.onclick=()=>{if(loading||!valid())return;record=rows.find(x=>x.id===b.dataset.adEdit)||null;if(record){draw();q("[data-ad-form]")?.scrollIntoView({behavior:"smooth",block:"start"});}});
 }
 async function refresh(initial){
  if(!valid()||loading)return;
  const request=++refreshVersion;
  const button=q("[data-ad-refresh]");if(button)button.disabled=true;
  try{
   const result=await db.from("skinfolds").select("*").eq("user_id",target).order("assessment_date",{ascending:false}).order("created_at",{ascending:false});
   if(!valid()||request!==refreshVersion)return;if(result.error)throw result.error;rows=result.data||[];
   if(initial)draw();else{q("[data-ad-history]").innerHTML=history(rows,editable);bindEdits();}
  }catch(err){if(valid()&&request===refreshVersion){if(initial)root.innerHTML='<section class="ad-panel"><h2>Adipometria</h2><p role="alert">Não foi possível carregar as avaliações.</p><button type="button" class="ad-secondary" data-ad-retry>Tentar novamente</button></section>';if(initial)q("[data-ad-retry]").onclick=()=>refresh(true);notify("Não foi possível carregar a adipometria: "+err.message,true);}}
  finally{if(button?.isConnected)button.disabled=false;}
 }
 root.innerHTML='<section class="ad-panel"><p role="status">Carregando avaliações por adipômetro…</p></section>';void refresh(true);
}
