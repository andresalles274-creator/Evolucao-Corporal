const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
(async()=>{
 const source=fs.readFileSync(path.join(__dirname,"../adipometry.js"),"utf8");
 const {calculate,PROTOCOLS,FOLDS}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 for(const sex of ["male","female"])for(const sites of [3,7]){
  const data={assessment_gender:sex,assessment_age:30,assessment_weight:80,protocol:PROTOCOLS[sites],...Object.fromEntries(Object.keys(FOLDS).map(k=>[k,15]))};
  const result=calculate(data),sum=sites*15;
  const expected=sex==="male"?(sites===3?495/(1.10938-.0008267*sum+.0000016*sum*sum-.0002574*30)-450:495/(1.112-.00043499*sum+.00000055*sum*sum-.00028826*30)-450):(sites===3?495/(1.0994921-.0009929*sum+.0000023*sum*sum-.0001392*30)-450:495/(1.097-.00046971*sum+.00000056*sum*sum-.00012828*30)-450);
  assert.equal(result.sum_mm,sum);assert.ok(Math.abs(result.body_fat_pct-expected)<1e-9);assert.ok(Math.abs(result.fat_mass_kg+result.fat_free_mass_kg-80)<1e-9);
  assert.throws(()=>calculate({...data,assessment_weight:""}));assert.throws(()=>calculate({...data,assessment_age:17}));assert.throws(()=>calculate({...data,thigh:""}));assert.throws(()=>calculate({...data,thigh:0}));
 }
 console.log("PASS: four JP equations, composition & invalid input");
 if(process.argv.includes("--unit"))return;
 const {chromium}=require("playwright");
 const base=path.resolve(__dirname,"..");
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url,"http://localhost").pathname;
  if(name==="/"){res.setHeader("Content-Type","text/html");return res.end('<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/adipometry.css"><div id="host"></div>');}
  const f=path.join(base,name);if(!f.startsWith(base)||!fs.existsSync(f)){res.statusCode=404;return res.end("not found");}
  res.setHeader("Content-Type",name.endsWith(".js")?"text/javascript":name.endsWith(".css")?"text/css":name.endsWith(".png")?"image/png":name.endsWith(".mjs")?"text/javascript":"text/plain");res.end(fs.readFileSync(f));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox"]});
 try {
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.goto("http://127.0.0.1:"+server.address().port);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.evaluate(async()=>{
  const mod=await import("/adipometry.js");const pi=await import("/presential-intake.js");
  const student={user_id:"test-a",full_name:"Aluno de teste A",age:30,gender:"male"},other={user_id:"test-b",full_name:"Aluno de teste B",age:30,gender:"female"};
  let records={skinfolds:[],coach_intake_visits:[],coach_intake_attachments:[]};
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
  window.show=(mode,id="test-a")=>{const root=document.querySelector("#host");root.replaceChildren();const sub=document.createElement("div");root.append(sub);if(mode==="visit"){pi.createPresentialIntake({db,students:()=>[student,other],authorized:()=>"mock-coach",notify,exit:()=>{}}).mount(sub);}else{mod.mountAdipometry(sub,{db,student:id===student.user_id?student:other,editable:mode==="coach",notify,defaults:{weight:80}});}};
  window.show("coach");
 });
 await page.locator("[data-ad-form]").waitFor();
 assert.equal(await page.locator("[data-ad-count]").textContent(),"0 de 7 pontos");
 assert.equal(await page.locator("[data-ad-site]").count(),4);
 await page.click('[data-ad-view="back"]');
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
 await page.evaluate(()=>window.show("student"));await page.getByRole("heading",{name:"Histórico de avaliações"}).waitFor();
 assert.equal(await page.locator("[data-ad-form]").count(),0);assert.equal(await page.locator("[data-ad-edit]").count(),0);assert.equal(await page.locator(".ad-history").count(),1);
 await page.evaluate(()=>window.show("student","test-b"));await page.getByText("Nenhuma avaliação por adipômetro registrada.").waitFor();
 await page.evaluate(()=>window.show("visit"));await page.locator("#pi-form").waitFor();
 await page.fill('[name=full_name]',"Aluno de teste A");await page.selectOption('[name=__student]',"test-a");await page.locator('[name=__consent]').check();await page.click("#pi-save");
 await page.locator("[data-ad-form]").waitFor();assert.equal(await page.locator(".ad-history").count(),1);
 await page.selectOption('[name=__student]',"test-b");assert.equal(await page.locator("[data-ad-form]").count(),0);
 assert.equal(await page.evaluate(()=>window.records.coach_intake_visits[0].linked_student_id),"test-a");
 assert.deepEqual(errors,[]);
 console.log("PASS: browser mobile coach create/edit, student read-only and isolation, presential linked history and unsaved relink");
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});

