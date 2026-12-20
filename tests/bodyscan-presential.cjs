const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright");
(async()=>{
  const base=path.resolve(__dirname,".."), prefix="/Evolucao-Corporal/";
  const server=http.createServer((req,res)=>{
    const pathname=new URL(req.url,"http://localhost").pathname;
    if(pathname===prefix){res.setHeader("Content-Type","text/html");return res.end('<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="./presential-intake.css"><div id="content"></div>');}
    if(!pathname.startsWith(prefix)){res.statusCode=404;return res.end();}
    const f=path.join(base,pathname.slice(prefix.length));
    if(!f.startsWith(base+"/")||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.statusCode=404;return res.end("not found");}
    res.setHeader("Content-Type",({".js":"text/javascript",".css":"text/css",".html":"text/html",".png":"image/png",".svg":"image/svg+xml"})[path.extname(f)]||"application/octet-stream");res.end(fs.readFileSync(f));
  });
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox"]});
  try{
    const url="http://127.0.0.1:"+server.address().port+prefix;
    const page=await browser.newPage({viewport:{width:800,height:1280}});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(url);
    await page.evaluate(async()=>{
      document.body.classList.add("presential-mode");
      const {createPresentialIntake}=await import("./presential-intake.js");
      window.writes=[];window.authorized=true;
      const db={from(table){let action="select";const chain={select(){return chain},eq(){return chain},order(){return chain},limit(){return chain},
        insert(v){window.writes.push([table,v]);action="write";return chain},update(v){window.writes.push([table,v]);action="write";return chain},
        then(resolve,reject){return Promise.resolve({data:action==="select"?[]:null,error:null}).then(resolve,reject)}};
        return chain;
      }};
      window.panel=createPresentialIntake({db,students:()=>[],authorized:()=>window.authorized?"coach-test":null,exit:()=>{},notify:()=>{}});
      await window.panel.mount(document.querySelector("#content"));
    });
    const open=page.getByRole("button",{name:"Abrir BodyScan 360"});
    assert.equal(await open.count(),1);
    await page.locator('[name=full_name]').fill("Ficha em andamento");
    await open.click();
    const dialog=page.locator(".pi-bodyscan-dialog");
    await dialog.waitFor();
    const frame=page.frameLocator(".pi-bodyscan-frame");
    await frame.getByRole("heading",{name:"Leitura corporal",exact:true}).waitFor();
    await frame.locator('.idle-body').evaluate(el=>el.decode());
    assert.ok(await frame.locator('.idle-body').evaluate(el=>el.naturalWidth>0));
    assert.equal(await page.locator("iframe").getAttribute("sandbox"),"allow-scripts allow-modals");
    const sandbox=await page.locator("iframe").elementHandle();
    const inner=await sandbox.contentFrame();
    assert.equal(await inner.evaluate(()=>{try{void parent.document.body;return false;}catch{return true;}}),true);
    assert.equal(await inner.locator('body').getByText('Ficha em andamento').count(),0);
    await page.screenshot({path:"/tmp/ec-bodyscan-tablet.png"});
    await frame.getByRole("button",{name:"Iniciar demonstração"}).click();
    await frame.locator("body.scan-immersive").waitFor();
    await dialog.locator(".pi-bodyscan-toolbar").waitFor({state:"hidden"});
    assert.equal(await frame.locator(".mast").isVisible(),false);
    assert.equal(await frame.locator(".side-rail").first().isVisible(),false);
    assert.equal(await frame.locator(".track").isVisible(),true);
    await frame.getByRole("button",{name:"Cancelar leitura"}).click();
    await frame.getByRole("heading",{name:"Leitura corporal",exact:true}).waitFor();
    await dialog.locator(".pi-bodyscan-toolbar").waitFor({state:"visible"});
    await frame.getByRole("button",{name:"Iniciar demonstração"}).click();
    await frame.locator("body.scan-immersive").waitFor();
    await frame.getByRole("heading",{name:"Composição corporal",exact:true}).waitFor({timeout:20000});
    await dialog.locator(".pi-bodyscan-toolbar").waitFor({state:"visible"});
    assert.equal(await page.evaluate(()=>window.writes.length),0,"Demonstração nunca grava resultados");
    await page.getByRole("button",{name:"Voltar à avaliação"}).click();await dialog.waitFor({state:"detached"});
    assert.equal(await page.locator('[name=full_name]').inputValue(),"Ficha em andamento","Ficha não perde preenchimento");
    await page.setViewportSize({width:390,height:844});await open.click();
    await frame.getByRole("heading",{name:"Leitura corporal",exact:true}).waitFor();
    await frame.locator('.idle-body').evaluate(el=>el.decode());
    await page.screenshot({path:"/tmp/ec-bodyscan-mobile.png"});
    await page.keyboard.press("Escape");await dialog.waitFor({state:"detached"});
    await page.evaluate(()=>window.authorized=false);
    await open.click();assert.equal(await dialog.count(),0,"Coach não autorizado não abre apresentação");
    assert.deepEqual(errors,[]);
    console.log("PASS: BodyScan 360 em tablet e celular; animação até resultados; isolamento; sem gravações; retorno preserva ficha; autorização.");
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
