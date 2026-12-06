const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('meal-image-editor.js','utf8');
class Element extends EventTarget{
 constructor(){super();this.isConnected=true;this.dataset={};this.children={};this.disabled=false;this.value='';}
 querySelector(s){return this.children[s];}
 querySelectorAll(){return Object.values(this.children);}
 setAttribute(){}
 remove(){this.isConnected=false;}
 showModal(){this.open=true;}
 click(){this.clicked=true;}
}
function setup({coach=true,uploadError=false,saveError=false}={}){
 const image=new Element(),window=new Element(),timers=new Map(),menus=[],saved=[],writes=[],uploads=[],removed=[],messages=[];
 image.dataset={mealImage:'meal-a',mealBlock:'1'};
 const meal={id:'meal-a',image_overrides:{0:'unchanged',1:'previous'}};
 let next=0;
 const bucket={upload:async(path,file)=>{uploads.push({path,file});return {error:uploadError?{}:null};},remove:async paths=>{removed.push(paths);return {error:null};}};
 const db={storage:{from:()=>bucket},from:()=>({upsert:(row,options)=>{writes.push({row,options});return {select:()=>({single:async()=>({data:saveError?null:row,error:saveError?{}:null})})};}})};
 const document={createElement:()=>{const e=new Element();for(const key of ['[role="status"]','[data-pick]','[data-cancel]','input'])e.children[key]=new Element();menus.push(e);return e;},body:{append(){}}};
 const c={document,window,AbortController,crypto:{randomUUID:()=> 'new-image'},Date,Math,Number,Error,setTimeout:f=>{timers.set(++next,f);return next;},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(source.replace('export function','function')+';this.create=createMealImageEditor;',c);
 const editor=c.create({db,authorized:()=>coach?'coach-a':null,getMeal:id=>id===meal.id?meal:null,onSaved:row=>{saved.push(row);meal.image_overrides[row.block_index]=row.object_path;},notify:(...m)=>messages.push(m)});
 const root={querySelectorAll:()=>[image]};editor.mount(root);
 const event=(name,props={})=>{const e=new Event(name,{cancelable:true});Object.assign(e,{isPrimary:true,button:0,clientX:0,clientY:0,...props});image.dispatchEvent(e);return e;};
 const hold=()=>{for(const [id,f]of timers){timers.delete(id);f();}};
 return {image,window,event,hold,menus,saved,writes,uploads,removed,messages,meal,editor,root};
}
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
 let t=setup();t.event('pointerdown');t.event('pointerup');t.hold();assert.equal(t.menus.length,0,'short tap must not open editor');
 t.event('pointerdown');t.event('pointermove',{clientX:20});t.hold();assert.equal(t.menus.length,0,'scroll gesture cancels hold');
 t.event('pointerdown');t.window.dispatchEvent(new Event('scroll'));t.hold();assert.equal(t.menus.length,0);
 t.event('pointerdown');t.event('pointercancel');t.hold();assert.equal(t.menus.length,0);
 t.event('pointerdown');t.hold();assert.equal(t.menus.length,1);assert.ok(t.menus[0].open);
 t.menus[0].querySelector('[data-pick]').onclick();assert.ok(t.menus[0].querySelector('input').clicked);
 const input=t.menus[0].querySelector('input');input.files=[{type:'image/png',size:100}];input.onchange();await flush();await flush();
 assert.equal(t.saved.length,1);assert.equal(t.saved[0].meal_id,'meal-a');assert.equal(t.saved[0].block_index,1);
 assert.equal(t.meal.image_overrides[0],'unchanged');assert.equal(t.meal.image_overrides[1],'coach-a/meal-a/new-image.png');
 assert.deepEqual(Array.from(t.removed[0]),['previous']);assert.equal(t.menus[0].isConnected,false);
 for(const args of [{uploadError:true},{saveError:true}]){
  t=setup(args);t.event('pointerdown');t.hold();const i=t.menus[0].querySelector('input');i.files=[{type:'image/jpeg',size:100}];i.onchange();await flush();await flush();
  assert.equal(t.saved.length,0);assert.equal(t.meal.image_overrides[1],'previous');assert.equal(t.menus[0].querySelector('[data-pick]').disabled,false);
  if(args.saveError)assert.ok(t.removed[0][0].endsWith('new-image.jpg'));
 }
 for(const file of [{type:'image/gif',size:50},{type:'image/png',size:11*1024*1024}]){
  t=setup();t.event('contextmenu');const i=t.menus[0].querySelector('input');i.files=[file];i.onchange();await flush();assert.equal(t.uploads.length,0);
 }
 t=setup({coach:false});t.event('pointerdown');t.hold();t.event('contextmenu');t.event('keydown',{key:'Enter'});assert.equal(t.menus.length,0);assert.equal(t.uploads.length,0);
 t=setup();t.event('pointerdown');t.editor.mount(t.root);t.hold();assert.equal(t.menus.length,0,'navigation cancels pending hold');
 const app=fs.readFileSync('app.js','utf8'),c={isCoach:true,SUPABASE_URL:'https://example.supabase.co',esc:String};
 vm.runInNewContext(app.slice(app.indexOf('function dietMealBlocks('),app.indexOf('function food(')),c);
 const meal={id:'meal-a',description:'PLANTÃO DIURNO:\nArroz com frango\nPLANTÃO NOTURNO:\nPão com ovos',image_overrides:{1:'11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222/33333333-3333-3333-3333-333333333333.jpg'}};
 let html=c.dietMealSections(meal.description,meal);
 assert.ok(html.includes('arroz-frango.jpg'));assert.ok(html.includes('diet-meal-images/'+meal.image_overrides[1]));assert.ok(html.includes('data-meal-block="1"'));
 assert.ok(!html.includes('<button'),'no visible edit trigger');
 c.isCoach=false;html=c.dietMealSections(meal.description,meal);assert.ok(!html.includes('data-meal-image'));assert.ok(html.includes(meal.image_overrides[1]),'student still sees custom photo');
 // Reload from the persisted table, keeping each override on its own meal.
 const records=[{id:'meal-a',plan_id:'plan-a',description:'Arroz com frango'},{id:'meal-b',plan_id:'plan-a',description:'Pão com ovos'}];
 const picture={meal_id:'meal-b',block_index:0,object_path:meal.image_overrides[1]};
 const loaded={data:{},loadErrors:{},isCurrentDataTarget:id=>id==='student-a',supabase:{from:table=>({select:()=>({eq:()=>({order:async()=>({data:[{id:'plan-a'}]})}),in:()=>table==='diet_plan_meals'?{order:async()=>({data:records.map(r=>({...r}))})}:Promise.resolve({data:[picture]})})})}};
 vm.runInNewContext(app.slice(app.indexOf('async function loadDietData('),app.indexOf('async function loadPhotos(')),loaded);
 await loaded.loadDietData('student-a');
 assert.equal(Object.keys(loaded.data.diet_plan_meals[0].image_overrides).length,0);
 assert.equal(loaded.data.diet_plan_meals[1].image_overrides[0],picture.object_path);
 console.log('Passed: hold, short tap, scroll cancellation, file picker, per-meal/shift persistence, upload failures, format/size validation, coach-only controls and student rendering.');
})().catch(e=>{console.error(e);process.exitCode=1});
