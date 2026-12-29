const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
(async()=>{
 const source=fs.readFileSync(path.join(__dirname,"../adipometry.js"),"utf8");
 const {calculate,PROTOCOLS,FOLDS,bodyVisual,bodyPoint}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 for(const sex of ["male","female"])for(const sites of [3,7]){
  const data={assessment_gender:sex,assessment_age:30,assessment_weight:80,protocol:PROTOCOLS[sites],...Object.fromEntries(Object.keys(FOLDS).map(k=>[k,15]))};
  const result=calculate(data),sum=sites*15;
  const expected=sex==="male"?(sites===3?495/(1.10938-.0008267*sum+.0000016*sum*sum-.0002574*30)-450:495/(1.112-.00043499*sum+.00000055*sum*sum-.00028826*30)-450):(sites===3?495/(1.0994921-.0009929*sum+.0000023*sum*sum-.0001392*30)-450:495/(1.097-.00046971*sum+.00000056*sum*sum-.00012828*30)-450);
  assert.equal(result.sum_mm,sum);assert.ok(Math.abs(result.body_fat_pct-expected)<1e-9);assert.ok(Math.abs(result.fat_mass_kg+result.fat_free_mass_kg-80)<1e-9);
  assert.throws(()=>calculate({...data,assessment_weight:""}));assert.throws(()=>calculate({...data,assessment_age:17}));assert.throws(()=>calculate({...data,thigh:""}));assert.throws(()=>calculate({...data,thigh:0}));
 }
 console.log("PASS: four JP equations, composition & invalid input");
 for(const sex of ["male","female"])for(const v of ["front","back","lateral"]){
  const visual=bodyVisual(sex,v);
  assert.equal(visual.file,sex+"-"+v+".webp");
  assert.ok(fs.existsSync(path.join(__dirname,"../adipometry-assets",visual.file)));
 }
 assert.equal(bodyVisual("","front").file,null);
 for(const k of Object.keys(FOLDS))for(const g of ["male","female"]){
  const [x,y]=bodyPoint(k,g);assert.ok(x>0&&x<300&&y>0&&y<500);
 }
 console.log("PASS: male/female plates, neutral fallback and per-sex landmarks");

 const {latestWeight}=await import("../presential-intake.js");
 const man=[{weight:66,assessment_date:"2026-12-20",created_at:"2026-12-20T13:00:00Z"}];
 const scan=[{measured_at:"2026-12-28T12:00:00Z",metrics:{weight:{value:63.4}}}];
 assert.equal(latestWeight(man,scan).weight,63.4);
 assert.equal(latestWeight([{weight:82,assessment_date:"2026-12-29",created_at:"2026-12-29T10:00:00Z"}],scan).weight,82);
 assert.equal(latestWeight([{weight:0,assessment_date:"2026-12-29"}],[]),null);
 console.log("PASS: latest manual/BodyScan reference weight and invalid data");
 if(process.argv.includes("--unit"))return;
 const {chromium}=require("playwright");
 const base=path.resolve(__dirname,"..");
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url,"http://localhost").pathname;
  if(name==="/"){res.setHeader("Content-Type","text/html");return res.end('<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/adipometry.css"><link rel="stylesheet" href="/presential-intake.css"><div id="host"></div>');}
  const f=path.join(base,name);if(!f.startsWith(base)||!fs.existsSync(f)){res.statusCode=404;return res.end("not found");}
  res.setHeader("Content-Type",name.endsWith(".js")?"text/javascript":name.endsWith(".css")?"text/css":name.endsWith(".png")?"image/png":name.endsWith(".webp")?"image/webp":name.endsWith(".mjs")?"text/javascript":"text/plain");res.end(fs.readFileSync(f));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox"]});
 try {
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.goto("http://127.0.0.1:"+server.address().port);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.evaluate(async()=>{
  const mod=await import("/adipometry.js");const pi=await import("/presential-intake.js");
  const student={user_id:"test-a",full_name:"Aluno de teste A",age:30,gender:"male",height_cm:175},other={user_id:"test-b",full_name:"Aluno de teste B",age:30,gender:null,height_cm:164};
  let records={skinfolds:[],coach_intake_visits:[],coach_intake_attachments:[],measurements:[{user_id:"test-a",assessment_date:"2026-12-20",weight:80,created_at:"2026-12-20T12:00:00Z"},{user_id:"test-b",assessment_date:"2026-12-26",weight:64,created_at:"2026-12-26T12:00:00Z"}],bodyscan_assessments:[{user_id:"test-b",measured_at:"2026-12-25T12:00:00Z",profile:{sex:"female"}}]};
  window.records=records;window.messages=[];const notify=(msg,err)=>window.messages.push({msg,err});
  const db={from(table){
   let filters=[],action="select",payload=null,one=false;
   const chain={select(){return chain},eq(k,v){filters.push([k,v]);return chain},order(){return chain},limit(){return chain},
    insert(v){action="insert";payload=v;return chain},update(v){action="update";payload=v;return chain},single(){one=true;return chain},
    then(resolve,reject){return Promise.resolve().then(()=>{
     let result=records[table].filter(x=>filters.every(([k,v])=>x[k]===v));
     if(action!=="select"){
      const obj={...payload,...(table==="skinfolds"?mod.calculate(payload):{})};
      if(action==="insert"){obj.id=String(records[table].length+1);obj.created_at=new Date().toISOString();records[table].push(obj);result=[obj];}
      else {result.forEach(x=>Object.assign(x,obj));}
     }
     return {data:one?result[0]:result,error:null};
    }).then(resolve,reject)}
   };return chain;
  }};
  window.show=(mode,id="test-a")=>{document.body.classList.toggle("presential-mode",mode==="visit");const root=document.querySelector("#host");root.replaceChildren();const sub=document.createElement("div");root.append(sub);if(mode==="visit"){pi.createPresentialIntake({db,students:()=>[student,other],authorized:()=>"mock-coach",notify,exit:()=>{}}).mount(sub);}else{mod.mountAdipometry(sub,{db,student:id===student.user_id?student:other,editable:mode==="coach",notify,defaults:{weight:80}});}};
  window.show("coach");
 });
 await page.locator("[data-ad-form]").waitFor();
 const checkPlate=async(sex,view)=>{
  const suffix=sex+"-"+view+".webp";
  await page.waitForFunction(s=>{const e=document.querySelector("[data-ad-body]");return e?.src.split("?")[0].endsWith(s)&&e.complete&&e.naturalWidth===600&&e.naturalHeight===1000},suffix);
 };
 await checkPlate("male","front");
 await page.fill("[name=abdominal]","14");
 await page.selectOption("[name=assessment_gender]","female");
 await checkPlate("female","front");
 assert.equal(await page.locator("[name=abdominal]").inputValue(),"14");
 await page.click('[data-ad-view="back"]');await checkPlate("female","back");
 await page.click('[data-ad-view="lateral"]');await checkPlate("female","lateral");
 await page.selectOption("[name=assessment_gender]","male");await checkPlate("male","lateral");
 await page.click('[data-ad-view="front"]');await checkPlate("male","front");
 await page.fill("[name=abdominal]","");
 assert.equal(await page.locator("[data-ad-count]").textContent(),"0 de 7 pontos");
 assert.equal(await page.locator("[data-ad-site]").count(),4);
 await page.click('[data-ad-view="back"]');await checkPlate("male","back");
 assert.equal(await page.locator("[data-ad-site]").count(),2);
 await page.click('[data-ad-site="triceps"]');
 assert.equal(await page.evaluate(()=>document.activeElement.name),"triceps");
 await page.fill('[name=triceps]',"12.5");
 assert.equal(await page.locator("[data-ad-count]").textContent(),"1 de 7 pontos");
 assert.equal(await page.locator('[data-ad-pin="triceps"].is-measured').count(),1);
 await page.click('[data-ad-view="lateral"]');
 assert.equal(await page.locator('[data-ad-site="midaxillary"]').count(),1);
 await page.click('[data-ad-site="midaxillary"]');
 assert.match(await page.locator("[data-ad-guide]").textContent(),/xifoide/);
 await page.selectOption('[name=protocol]',{label:"3 dobras"});
 assert.equal(await page.locator("[data-ad-folds] input:visible").count(),3);
 assert.equal(await page.locator("[data-ad-count]").textContent(),"0 de 3 pontos");
 await page.selectOption('[name=assessment_gender]',"female");
 assert.equal(await page.locator("[data-ad-site=chest]").count(),0);
 await page.click('[data-ad-view="back"]');
 assert.equal(await page.locator('[data-ad-site="triceps"]').count(),1);
 await page.selectOption('[name=assessment_gender]',"male");
 assert.equal(await page.locator('[data-ad-site="chest"]').count(),1);
 await page.click('[data-ad-site="chest"]');
 assert.equal(await page.evaluate(()=>document.activeElement.name),"chest");
 for(const k of ["chest","abdominal","thigh"])await page.fill('[name='+k+']',"15");
 assert.equal(await page.locator("[data-ad-count]").textContent(),"3 de 3 pontos");
 assert.equal(await page.locator("[data-ad-next]").isDisabled(),true);
 await page.click(".ad-primary");await page.locator(".ad-saved").waitFor();
 assert.match(await page.locator(".ad-saved").textContent(),/Gordura estimada/);
 await page.waitForFunction(()=>window.records.skinfolds.length===1);
 assert.equal(await page.evaluate(()=>window.records.skinfolds[0].triceps),null);
 await page.getByRole("button",{name:"Corrigir avaliação"}).click();await page.fill("[name=thigh]","18");await page.click(".ad-primary");await page.waitForFunction(()=>window.records.skinfolds[0].thigh===18);
 assert.equal(await page.evaluate(()=>window.records.skinfolds.length),1);
 await page.evaluate(()=>window.show("student"));await page.locator(".ad-history").waitFor();
 assert.equal(await page.locator("[data-ad-form]").count(),0);assert.equal(await page.locator("[data-ad-edit]").count(),0);assert.equal(await page.locator(".ad-history").count(),1);
 await page.evaluate(()=>window.show("student","test-b"));await page.getByText("Nenhuma avaliação por adipômetro registrada.").waitFor();
 await page.evaluate(()=>window.show("visit"));await page.locator("#pi-form").waitFor();
 await page.click("#pi-go-bodyscan");
 assert.equal(await page.locator("#pi-form").isVisible(),false);
 await page.selectOption("#pi-bs-student","test-b");
 await page.locator(".bs-launch-form").waitFor();
 await page.waitForFunction(()=>document.querySelector('.bs-launch-form [name=reference]').value==='64');
 assert.equal(await page.evaluate(()=>window.records.coach_intake_visits.length),0);
 await page.click("#pi-return-intake");assert.equal(await page.locator("#pi-form").isVisible(),true);

 await page.selectOption('[name=__student]',"test-a");
 await page.locator("[data-ad-form]").waitFor();await checkPlate("male","front");
 assert.equal(await page.locator("#pi-bs-student").inputValue(),"test-a");
 await page.waitForFunction(()=>document.querySelector('[name=weight]').value==='80');
 assert.equal(await page.locator('[name=full_name]').inputValue(),"Aluno de teste A");
 assert.equal(await page.locator('[name=height_cm]').inputValue(),"175");
 assert.equal(await page.locator('[name=age]').inputValue(),"30");
 assert.equal(await page.locator('[name=assessment_weight]').inputValue(),"80");
 assert.equal(await page.evaluate(()=>window.records.coach_intake_visits.length),0);
 await page.selectOption('[name=protocol]',{label:"3 dobras"});
 for(const k of ["chest","abdominal","thigh"])await page.fill('[data-ad-form] [name='+k+']',"15");
 await page.click(".ad-primary");
 assert.equal(await page.evaluate(()=>window.records.coach_intake_visits.length),0);
 await page.locator('[name=__consent]').check();
 await page.click(".ad-primary");await page.locator(".ad-saved").waitFor();
 assert.equal(await page.evaluate(()=>window.records.coach_intake_visits[0].linked_student_id),"test-a");
 assert.equal(await page.evaluate(()=>window.records.skinfolds.length),2);
 await page.selectOption('[name=__student]',"test-b");
 assert.equal(await page.locator('[name=__student]').inputValue(),"test-a");
 await page.click("#pi-new");await page.selectOption('[name=__student]',"test-b");
 await page.waitForFunction(()=>document.querySelector('[name=weight]').value==='64');
 assert.equal(await page.locator('[name=assessment_weight]').inputValue(),"64");await checkPlate("female","front");
 assert.equal(await page.locator('#pi-form [name=gender]').inputValue(),"female");
 await page.selectOption('#pi-form [name=gender]',"male");await checkPlate("male","front");
 await page.click('[data-ad-gender=female]');await checkPlate("female","front"); 
 assert.equal(await page.locator('#pi-form [name=gender]').inputValue(),"female");
 assert.deepEqual(errors,[]);
 console.log("PASS: browser mobile coach create/edit, student read-only and isolation, presential linked history and unsaved relink");
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});

