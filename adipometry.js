// One shared history for the coach, student and linked presential assessment.
export const PROTOCOLS = {3:"Jackson & Pollock — 3 dobras",7:"Jackson & Pollock — 7 dobras"};
export const FOLDS = {chest:"Peitoral",midaxillary:"Axilar média",triceps:"Tríceps",subscapular:"Subescapular",suprailiac:"Suprailíaca",abdominal:"Abdominal",thigh:"Coxa"};
const keys=Object.keys(FOLDS);
const VIEWS={front:"Frente",back:"Costas",lateral:"Lateral direita"};
// Coordinates use the same 300 × 500 plate space for every body illustration
// (person's right side). No body is displayed until a reference sex is known.
const SITES={
 chest:{view:"front",point:[108,141],button:[68,112],direction:"Diagonal",guide:g=>g==="female"?"Entre a linha axilar anterior e o mamilo, a um terço da distância a partir da axila.":g==="male"?"A meio caminho entre a linha axilar anterior e o mamilo.":"Selecione o sexo de referência para localizar o ponto peitoral."},
 midaxillary:{view:"lateral",point:[150,174],button:[233,174],direction:"Vertical",guide:()=>"Na linha axilar média do tronco, à altura da extremidade inferior do esterno (processo xifoide). Na vista 3D, o ponto indica a projeção dessa região, não o braço."},
 triceps:{view:"back",point:[219,171],button:[273,170],direction:"Vertical",guide:()=>"No centro posterior do braço, a meio caminho entre o acrômio e o olécrano, com o braço relaxado."},
 subscapular:{view:"back",point:[174,172],button:[107,178],direction:"Diagonal (45°)",guide:()=>"De 1 a 2 cm abaixo do ângulo inferior da escápula direita."},
 suprailiac:{view:"front",point:[111,224],button:[57,251],direction:"Diagonal",guide:()=>"Logo acima da crista ilíaca, na linha axilar anterior, seguindo a inclinação natural da crista."},
 abdominal:{view:"front",point:[140,215],button:[211,209],direction:"Vertical",guide:()=>"A 2 cm à direita do umbigo."},
 thigh:{view:"front",point:[124,318],button:[72,318],direction:"Vertical",guide:()=>"Na linha média da parte anterior da coxa, entre a prega inguinal e a borda superior da patela."}
};
// Individual landmarks calibrated on the approved male/female view crops.
const MODEL_POINTS={
 male:{chest:[116,129],midaxillary:[150,160],triceps:[198,151],subscapular:[176,155],suprailiac:[116,207],abdominal:[139,196],thigh:[118,294]},
 female:{chest:[111,135],midaxillary:[145,158],triceps:[199,145],subscapular:[175,154],suprailiac:[117,207],abdominal:[139,194],thigh:[118,295]}
};
export const referenceSex=v=>v==="female"||v==="male"?v:"";
export function bodyVisual(gender,view){
 const sex=referenceSex(gender);
 const safeView=Object.hasOwn(VIEWS,view)?view:"front";
 return {file:sex?`${sex}-${safeView}.webp`:null,label:sex==="male"?"masculino":sex==="female"?"feminino":"não informado"};
}
export function bodyPoint(site,gender){return MODEL_POINTS[gender]?.[site]||SITES[site]?.point;}
const measured=x=>Number.isFinite(num(x))&&num(x)>=0.1&&num(x)<=100;
function marker(k,i,gender){
 const site=SITES[k],point=bodyPoint(k,gender);
 const [x,y]=point,[bx,by]=site.button;
 const distance=Math.hypot(bx-x,by-y),angle=Math.atan2((by-y),(bx-x))*180/Math.PI;
 return `<span class="ad-pin" data-ad-pin="${k}" style="--px:${x/3}%;--py:${y/5}%;--bx:${bx/3}%;--by:${by/5}%;--length:${distance/3}%;--angle:${angle}deg"><span class="ad-pin-line" aria-hidden="true"></span><span class="ad-pin-dot" aria-hidden="true"></span><button type="button" class="ad-pin-button" data-ad-site="${k}" aria-label="${FOLDS[k]}: inserir medida" title="${FOLDS[k]}">${i+1}</button></span>`;
}
function mapHtml(){
 return `<section class="ad-map" aria-label="Mapa corporal das dobras">
 <div class="ad-map-head"><div><h4>Mapa das dobras</h4><span class="ad-map-caption">Toque no ponto para registrar a medida.</span></div><strong data-ad-count role="status">0 pontos</strong></div>
 <progress class="ad-progress" data-ad-progress value="0" max="7" aria-label="Dobras preenchidas"></progress>
 <div class="ad-measure-layout"><div class="ad-visual">
 <div class="ad-view-tabs ad-gender-tabs" role="group" aria-label="Sexo de referência do modelo"><button type="button" data-ad-gender="male" aria-pressed="false">Masculino</button><button type="button" data-ad-gender="female" aria-pressed="false">Feminino</button></div>
 <div class="ad-gender-state" data-ad-gender-state role="status"></div>
 <div class="ad-view-tabs" data-ad-view-tabs role="group" aria-label="Vista do corpo">${Object.entries(VIEWS).map(([v,label])=>`<button type="button" data-ad-view="${v}" aria-pressed="false">${label}</button>`).join("")}</div>
 <div class="ad-plate" data-ad-plate hidden><div class="ad-plate-label" data-ad-view-title></div><img data-ad-body alt="" width="600" height="1000" decoding="async"><div data-ad-markers></div><span class="ad-right-label">D = direita da pessoa</span></div>
 <div class="ad-legend" data-ad-legend><span><i></i> A medir</span><span><i></i> Preenchido</span></div>
 </div><div class="ad-measure-fields"><div class="ad-guide" data-ad-guide></div><div data-ad-field-slot></div><button type="button" class="ad-secondary ad-next" data-ad-next>Próxima dobra ›</button></div></div>
 <p class="ad-map-caption ad-map-note">Desenho esquemático para localizar as regiões; confirme os pontos anatômicos na pessoa. Meça o lado direito, em pé, e use leituras repetidas concordantes.</p>
 </section>`;
}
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
export function mountAdipometry(root,{db,student,editable=false,defaults={},notify=()=>{},active=()=>true,onSaved=()=>{},beforeSave=()=>{},onReferenceGender=()=>{}}){
 if(!root||!student?.user_id)return;
 const target=student.user_id;
 let rows=[],record=null,lastSaved=null,loading=false,refreshVersion=0,historyState="loading";
 let currentGender=referenceSex(defaults.gender)||referenceSex(student.gender),genderClaimed=!!currentGender,genderOrigin="";
 let setGenderFromHistory=()=>{};
 const live=()=>root.isConnected&&active();
 const q=s=>root.querySelector(s);
 const valid=()=>live()&&student.user_id===target;
 const seed=()=>({assessment_date:today(),assessment_age:defaults.age||student.age||"",assessment_gender:currentGender,assessment_weight:defaults.weight??"",protocol:PROTOCOLS[7]});
 function formHtml(v){
  return `<form class="ad-form" data-ad-form><h3>${record?"Corrigir avaliação":"Nova avaliação"}</h3><div class="ad-grid">
  ${field("Data da avaliação","assessment_date","date",v.assessment_date,"required")}
  ${field("Peso na avaliação (kg)","assessment_weight","number",v.assessment_weight,'required min="1" max="500" step="0.01"')}
  ${field("Idade na avaliação (anos)","assessment_age","number",v.assessment_age,'required min="18" max="61" step="1"')}
  <label class="ad-field"><span>Sexo de referência da equação</span><select name="assessment_gender" required><option value="">Selecione</option><option value="male" ${v.assessment_gender==="male"?"selected":""}>Masculino</option><option value="female" ${v.assessment_gender==="female"?"selected":""}>Feminino</option></select></label>
  <label class="ad-field"><span>Protocolo Jackson &amp; Pollock</span><select name="protocol" required><option value="${esc(PROTOCOLS[7])}" ${v.protocol!==PROTOCOLS[3]?"selected":""}>7 dobras</option><option value="${esc(PROTOCOLS[3])}" ${v.protocol===PROTOCOLS[3]?"selected":""}>3 dobras</option></select></label>
  </div><p class="ad-muted">Medidas em milímetros. Faixa etária dos estudos: homens 18–61 e mulheres 18–55. Resultados estimados, não diagnósticos.</p>
  ${mapHtml()}
  <div class="ad-grid" data-ad-folds>${keys.map(k=>field(FOLDS[k]+" (mm)",k,"number",v[k]??"",'min="0.1" max="100" step="0.1" inputmode="decimal"')).join("")}</div>
  <div data-ad-preview aria-live="polite"></div><div class="ad-actions"><button type="submit" class="ad-primary">OK · Calcular e salvar</button>${record?'<button type="button" class="ad-secondary" data-ad-cancel>Cancelar correção</button>':""}</div></form>`;
 }
 function draw(){
  if(!valid())return;
  root.innerHTML=`<section class="ad-panel"><h2>Adipometria • Dobras cutâneas</h2><p class="ad-muted">${esc(student.full_name||"Aluno")} · Histórico compartilhado com o coach</p>${editable&&lastSaved?`<div class="ad-saved" role="status"><strong>✓ Avaliação salva · ${esc(date(lastSaved.assessment_date))}</strong>${metrics(lastSaved)}<p class="ad-map-caption">Estimativa pelo protocolo selecionado; resultado registrado no histórico.</p></div>`:""}${editable?formHtml(record?{...seed(),...Object.fromEntries(Object.entries(record).filter(([,v])=>v!=null))}:seed()):""}<div class="ad-history-head"><h3>Histórico de avaliações</h3><button type="button" class="ad-secondary" data-ad-refresh>Atualizar</button></div><div data-ad-history>${historyState==="loading"?'<p class="ad-muted" role="status">Carregando histórico…</p>':historyState==="error"?'<p class="ad-muted" role="alert">Não foi possível carregar o histórico. Toque em Atualizar.</p>':history(rows,editable)}</div></section>`;
  bind();
 }
 function bind(){
  if(q("[data-ad-refresh]"))q("[data-ad-refresh]").onclick=()=>refresh(false);
  const form=q("[data-ad-form]");
  if(form){
   const read=()=>Object.fromEntries(new FormData(form).entries());
   const foldGrid=q("[data-ad-folds]"),markers=q("[data-ad-markers]"),body=q("[data-ad-body]");
   q("[data-ad-field-slot]").replaceWith(foldGrid);
   let selected=null,view="front",mapSignature="";
   const sitesNow=()=>foldKeys(form.elements.protocol.value,form.elements.assessment_gender.value);
   const isMeasured=k=>measured(form.elements[k].value)&&form.elements[k].validity.valid;
   function selectSite(k,focus=false){
    if(!sitesNow().includes(k))return;
    selected=k;view=SITES[k].view;preview();
    if(focus)form.elements[k].focus();
   }
   const preview=()=>{
    const gender=referenceSex(form.elements.assessment_gender.value),sites=sitesNow();
    form.querySelectorAll("[data-ad-gender]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.adGender===gender)));
    q("[data-ad-gender-state]").textContent=gender?(genderOrigin&&!record?genderOrigin+" · confira o sexo de referência.":"Modelo 3D "+bodyVisual(gender,view).label):"Selecione Masculino ou Feminino para exibir o modelo 3D.";
    q("[data-ad-plate]").hidden=!gender;
    q("[data-ad-view-tabs]").hidden=!gender;
    q("[data-ad-legend]").hidden=!gender;
    keys.forEach(k=>{const input=form.elements[k],show=sites.includes(k);input.closest("label").hidden=!show;input.disabled=!show;input.required=show;});
    if(!sites.includes(selected)){
     selected=sites.find(k=>!isMeasured(k))||sites[0]||null;
     view=selected?SITES[selected].view:"front";
    }
    const completed=sites.filter(isMeasured);
    q("[data-ad-count]").textContent=`${completed.length} de ${sites.length} pontos`;
    const progress=q("[data-ad-progress]");progress.max=sites.length||1;progress.value=completed.length;
    form.querySelectorAll("[data-ad-view]").forEach(b=>{
     const name=b.dataset.adView,count=sites.filter(k=>SITES[k].view===name),done=count.filter(k=>completed.includes(k)).length;
     b.textContent=VIEWS[name]+(count.length?` ${done}/${count.length}`:"");
     b.setAttribute("aria-pressed",String(name===view));b.disabled=!gender||!count.length;
    });
    const signature=JSON.stringify([gender,sites,view]);
    if(signature!==mapSignature){
     mapSignature=signature;
     const visual=bodyVisual(gender,view);
     if(visual.file)body.src=new URL(`./adipometry-assets/${visual.file}?v=3d2`,import.meta.url).href;
     else body.removeAttribute("src");
     body.alt=`Modelo anatômico ${visual.label}: ${VIEWS[view]}. Marcas no lado direito da pessoa.`;
     q("[data-ad-view-title]").textContent=view==="front"?"D ← Frente":view==="back"?"Costas → D":"Lado direito";
     markers.innerHTML=gender?sites.map((k,i)=>SITES[k].view===view?marker(k,i,gender):"").join(""):"";
     markers.querySelectorAll("[data-ad-site]").forEach(b=>b.onclick=()=>selectSite(b.dataset.adSite,true));
    }
    markers.querySelectorAll("[data-ad-pin]").forEach(pin=>{
     const k=pin.dataset.adPin,done=completed.includes(k),active=k===selected,b=pin.querySelector("button");
     pin.classList.toggle("is-measured",done);pin.classList.toggle("is-active",active);
     b.textContent=done?"✓":String(sites.indexOf(k)+1);b.setAttribute("aria-pressed",String(active));
     b.setAttribute("aria-label",FOLDS[k]+(done?": "+form.elements[k].value+" mm, editar":": inserir medida"));
    });
    keys.forEach(k=>{
     const label=form.elements[k].closest("label"),i=sites.indexOf(k);
     label.classList.toggle("is-measured",completed.includes(k));label.classList.toggle("is-active",k===selected);
     label.querySelector("span").textContent=(i>=0?`${i+1}. `:"")+FOLDS[k]+" (mm)";
    });
    const guide=q("[data-ad-guide]");
    if(selected){
     const site=SITES[selected];
     guide.innerHTML=`<strong>${sites.indexOf(selected)+1}. ${FOLDS[selected]}</strong><span class="ad-direction">${site.direction}</span><p>${site.guide(gender)}</p>`;
    }else guide.innerHTML='<p>Selecione o sexo de referência para usar o protocolo de 3 dobras.</p>';
    const next=q("[data-ad-next]");
    next.disabled=!sites.length||completed.length===sites.length;
    next.textContent=sites.length&&completed.length===sites.length?"Todas as dobras preenchidas ✓":"Próxima dobra ›";
    const box=q("[data-ad-preview]");
    try{box.innerHTML='<h3>Resultado estimado</h3>'+metrics(calculate(read()));}catch(e){box.innerHTML='<p class="ad-muted">'+esc(e.message)+'</p>';}
   };
   form.querySelectorAll("[data-ad-view]").forEach(b=>b.onclick=()=>{
    const k=sitesNow().find(k=>SITES[k].view===b.dataset.adView&&!isMeasured(k))||sitesNow().find(k=>SITES[k].view===b.dataset.adView);
    if(k)selectSite(k);
   });
   keys.forEach(k=>form.elements[k].addEventListener("focus",()=>selectSite(k)));
   const nextSite=()=>{
    const sites=sitesNow(),index=sites.indexOf(selected),ordered=sites.slice(index+1).concat(sites.slice(0,index+1));
    const missing=ordered.find(k=>!isMeasured(k));
    if(missing)selectSite(missing,true);
   };
   q("[data-ad-next]").onclick=nextSite;
   form.addEventListener("keydown",e=>{if(e.key==="Enter"&&keys.includes(e.target.name)){e.preventDefault();if(sitesNow().every(isMeasured))form.querySelector('button[type="submit"]').focus();else nextSite();}});
   const genderInput=form.elements.assessment_gender;
   const chooseGender=(value,source="")=>{
    const gender=referenceSex(value);
    if(source&&(genderClaimed||genderInput.value||!gender||record))return;
    if(!source)genderClaimed=true;
    currentGender=gender;genderOrigin=source;genderInput.value=gender;
    onReferenceGender(gender,source);preview();
   };
   setGenderFromHistory=(value,source)=>{if(valid()&&form.isConnected)chooseGender(value,source)};
   form.querySelectorAll("[data-ad-gender]").forEach(b=>b.onclick=()=>chooseGender(b.dataset.adGender));
   form.oninput=form.onchange=e=>{if(e.target===genderInput)chooseGender(genderInput.value);else preview()};
   preview();
   if(q("[data-ad-cancel]"))q("[data-ad-cancel]").onclick=()=>{record=null;draw()};
   form.onsubmit=async e=>{
    e.preventDefault();if(loading||!valid())return;
    const v=read();try{calculate(v);}catch(err){notify(err.message,true);return;}
    const sites=foldKeys(v.protocol,v.assessment_gender);
    const payload={user_id:target,assessment_date:v.assessment_date,protocol:v.protocol,assessment_age:num(v.assessment_age),assessment_gender:v.assessment_gender,assessment_weight:num(v.assessment_weight)};
    keys.forEach(k=>payload[k]=sites.includes(k)?num(v[k]):null);
    const id=record?.id;let saved=false;++refreshVersion;loading=true;const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="Salvando...";
    try{
     await beforeSave(payload);if(!valid())return;
     const result=id?await db.from("skinfolds").update(payload).eq("id",id).eq("user_id",target).select("*").single():await db.from("skinfolds").insert(payload).select("*").single();
     if(result.error||!result.data)throw result.error||Error("O registro não foi confirmado.");
     saved=true;record=null;if(valid()){historyState="ready";lastSaved=result.data;rows=[result.data,...rows.filter(x=>x.id!==result.data.id)].sort((a,b)=>String(b.assessment_date).localeCompare(String(a.assessment_date))||String(b.created_at).localeCompare(String(a.created_at)));draw();q(".ad-saved")?.scrollIntoView({behavior:"smooth",block:"start"});notify("Avaliação salva e sincronizada.");Promise.resolve(onSaved()).catch(()=>{});}
    }catch(err){if(valid())notify("Não foi possível salvar: "+err.message,true);}
    finally{loading=false;if(button.isConnected){button.disabled=false;button.textContent="OK · Calcular e salvar";}if(valid()&&(saved||historyState==="loading"))void refresh(false);}
   };
  }
  bindEdits();
 }
 function bindEdits(){
  root.querySelectorAll("[data-ad-edit]").forEach(b=>b.onclick=()=>{if(loading||!valid())return;record=rows.find(x=>x.id===b.dataset.adEdit)||null;if(record){lastSaved=null;draw();q("[data-ad-form]")?.scrollIntoView({behavior:"smooth",block:"start"});}});
 }
 async function refresh(initial){
  if(!valid()||loading)return;
  const request=++refreshVersion;
  const button=q("[data-ad-refresh]");if(button)button.disabled=true;
  try{
   const result=await db.from("skinfolds").select("*").eq("user_id",target).order("assessment_date",{ascending:false}).order("created_at",{ascending:false});
   if(!valid()||request!==refreshVersion)return;if(result.error)throw result.error;rows=result.data||[];historyState="ready";
   if(initial)draw();else{q("[data-ad-history]").innerHTML=history(rows,editable);bindEdits();}
  }catch(err){if(valid()&&request===refreshVersion){historyState="error";if(!initial&&q("[data-ad-history]"))q("[data-ad-history]").innerHTML='<p role="alert" class="ad-muted">Não foi possível carregar o histórico. Toque em Atualizar.</p>';if(initial)root.innerHTML='<section class="ad-panel"><h2>Adipometria</h2><p role="alert">Não foi possível carregar as avaliações.</p><button type="button" class="ad-secondary" data-ad-retry>Tentar novamente</button></section>';if(initial)q("[data-ad-retry]").onclick=()=>refresh(true);notify("Não foi possível carregar a adipometria: "+err.message,true);}}
  finally{if(button?.isConnected)button.disabled=false;}
 }
 async function prefillReferenceGender(){
  // Never infer from the student's name or overwrite a manual selection.
  if(!editable||genderClaimed||currentGender||!valid())return;
  const prior=rows.find(r=>referenceSex(r.assessment_gender));
  if(prior){setGenderFromHistory(prior.assessment_gender,"Referência da última adipometria");return}
  try{
   const result=await db.from("bodyscan_assessments").select("profile,measured_at").eq("user_id",target).order("measured_at",{ascending:false}).limit(10);
   if(!valid()||genderClaimed||currentGender||result.error)return;
   const scan=(result.data||[]).find(r=>referenceSex(r.profile?.sex));
   if(scan)setGenderFromHistory(scan.profile.sex,"Referência do BodyScan 360");
  }catch(_){/* Keep explicit selection available when history is unavailable. */}
 }
 draw();void refresh(false).then(prefillReferenceGender);
}

