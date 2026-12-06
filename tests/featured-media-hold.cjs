const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('featured-exercise.js','utf8');
async function render({coach=true,rows=[]}={}){
 const element={isConnected:true,innerHTML:'',querySelector:()=>null};
 const c={coach,uid:'coach-id',loading:false,loadRevision:0,latestRows:[],gender:'masculino',sexes:[['masculino','Masculino'],['feminino','Feminino']],esc:String,db:{from:()=>({select:async()=>({data:rows})})},document:{getElementById:()=>element}};
 vm.runInNewContext(source.slice(source.indexOf('async function load('),source.indexOf('function openFeaturedMenu(')),c);
 await c.load();return element.innerHTML;
}
async function replace({coach=true,type='video/mp4',size=100,saveError=false}={}){
 const fields=Object.fromEntries(['[name="title"]','[name="description"]','[name="video"]','[role="status"]','[data-pick]','[data-cancel]'].map(k=>[k,{value:'',disabled:false}]));
 const form={querySelector:k=>fields[k],querySelectorAll:()=>Object.values(fields)};
 const box={querySelector:()=>form};const state={patch:null,uploads:0,loads:0,closed:0};
 const storage={upload:async()=>{state.uploads++;return {};}},db={storage:{from:()=>storage},from:()=>({upsert:(patch,options)=>{state.patch=patch;assert.equal(options.onConflict,'audience');return {select:()=>({single:async()=>({error:saveError?{}:null,data:saveError?null:{audience:'feminino'}})})};}})};
 const c={coach,uid:'coach-id',mediaMenu:box,uploadBusy:false,esc:String,db,crypto:{randomUUID:()=> 'new-video'},Date,Error,closeFeaturedMenu:()=>state.closed++,load:async()=>state.loads++};
 vm.runInNewContext(source.slice(source.indexOf('function editor('),source.indexOf('async function remove(')),c);
 c.editor('feminino',{title:'Nome existente',description:'Orientação existente'},box);
 if(!coach)return state;
 assert.equal(fields['[name="title"]'].value,'Nome existente');assert.equal(fields['[name="description"]'].value,'Orientação existente');
 fields['[name="video"]'].files=[{type,size}];await form.onsubmit({preventDefault(){}});
 return state;
}
(async()=>{
 const rows=[{audience:'masculino',title:'Exemplo',video_path:'masculino/example.mp4'}];
 let html=await render({rows});assert.ok(html.includes('data-featured-hold="masculino"'));assert.ok(html.includes('data-featured-hold="feminino"'));assert.ok(!html.includes('<button'),'no permanent media edit buttons');
 html=await render({coach:false,rows});assert.ok(!html.includes('data-featured-hold'));assert.ok(html.includes('Exemplo'));assert.ok(!html.includes('Toque e segure'));
 let r=await replace();assert.equal(r.patch.audience,'feminino');assert.equal(r.patch.title,'Nome existente');assert.equal(r.patch.description,'Orientação existente');assert.equal(r.loads,1);assert.equal(r.closed,1);
 for(const args of [{coach:false},{type:'text/html'},{size:101*1024*1024}]){r=await replace(args);assert.equal(r.uploads,0);assert.equal(r.patch,null);}
 r=await replace({saveError:true});assert.equal(r.loads,0);assert.equal(r.closed,0);
 console.log('Passed: no permanent extra-video buttons, coach-only gesture attributes, correct audience, existing title/cues preserved, file validation and save failures.');
})().catch(e=>{console.error(e);process.exitCode=1});
