const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('dashboard-pages.js','utf8').replaceAll('export function','function');
function setup(page='home'){
 const root=new EventTarget(),destinations=[],surface={dataset:{dashboardPage:page}};
 let active=page,blocked=false,dialog=false;
 root.querySelector=()=>dialog?{}:null;
 const target={closest:s=>s==='[data-dashboard-page]'?surface:(blocked?{}:null)};
 const c={AbortController,Date,Math};vm.runInNewContext(source+';this.create=createDashboardSwipe;',c);
 const swipe=c.create({window:{innerWidth:390},read:()=>active,onNavigate:r=>destinations.push(r)});swipe.mount(root);
 const emit=(type,x,y,{multiple=false,remaining=false}={})=>{
  const e=new Event(type);Object.defineProperty(e,'target',{value:target});
  e.touches=type==='touchstart'?[{clientX:x,clientY:y},...(multiple?[{clientX:150,clientY:10}]:[])]:remaining?[{}]:[];
  e.changedTouches=[{clientX:x,clientY:y}];root.dispatchEvent(e);
 };
 return {destinations,emit,swipe,root,block:()=>blocked=true,dialog:()=>dialog=true,change:()=>active='food',tabs:c.dashboardTabs};
}
let t=setup();t.emit('touchstart',260,200);t.emit('touchend',100,205);assert.deepEqual(t.destinations,['extras']);
t=setup('extras');t.emit('touchstart',100,200);t.emit('touchend',270,205);assert.deepEqual(t.destinations,['home']);
for(const [x,y,endX,endY] of [[15,200,180,200],[380,200,100,200],[200,200,180,205],[240,200,100,400],[120,200,260,200]]){
 t=setup();t.emit('touchstart',x,y);t.emit('touchend',endX,endY);assert.equal(t.destinations.length,0,'edge gestures, taps, vertical scrolling and wrong direction are preserved');
}
for(const prepare of [x=>x.block(),x=>x.dialog(),x=>x.change()]){t=setup();prepare(t);t.emit('touchstart',260,200);t.emit('touchend',100,200);assert.equal(t.destinations.length,0);}
t=setup();t.emit('touchstart',260,200,{multiple:true});t.emit('touchend',100,200);assert.equal(t.destinations.length,0);
t=setup();t.emit('touchstart',260,200);t.emit('touchcancel',100,200);t.emit('touchend',100,200);assert.equal(t.destinations.length,0);
t=setup();t.emit('touchstart',260,200);t.swipe.mount(t.root);t.emit('touchend',100,200);assert.equal(t.destinations.length,0);
assert.ok(t.tabs('home').includes('Início'));assert.ok(t.tabs('home').includes('Exercícios extras'));assert.ok(t.tabs('extras').includes('aria-selected="true" data-dashboard-tab="extras"'));assert.equal(t.tabs('food'),'');
const featured=fs.readFileSync('featured-exercise.js','utf8');
let host=null,created=0,loads=0;
const c={uid:'user',uploadBusy:false,closeFeaturedMenu(){},document:{getElementById:()=>host,createElement:()=>{created++;return {innerHTML:'',id:''};}},load:()=>loads++};
vm.runInNewContext(featured.slice(featured.indexOf('function mount(){'),featured.indexOf('async function load(){')),c);
c.mount();assert.equal(created,0,'extras never mount without the dedicated route host');
host={child:null,querySelector(){return this.child;},replaceChildren(el){this.child=el;}};c.mount();c.mount();assert.equal(created,1);assert.equal(loads,1,'exactly one extras panel in its dedicated host');
// Opening extras again while the first request is pending must render the new host.
(async()=>{
 const pending=[],a={isConnected:true,innerHTML:'old'},b={isConnected:true,innerHTML:'new',querySelector:()=>null};let current=a;
 const context={uid:'user',coach:true,gender:'',loading:false,loadRevision:0,latestRows:[],sexes:[['masculino','Masculino']],esc:String,document:{getElementById:()=>current},db:{from:()=>({select:()=>new Promise(resolve=>pending.push(resolve))})}};
 vm.runInNewContext(featured.slice(featured.indexOf('async function load(){'),featured.indexOf('function openFeaturedMenu(')),context);
 const first=context.load();a.isConnected=false;current=b;const second=context.load();
 pending[0]({data:[]});await first;assert.equal(a.innerHTML,'old');
 pending[1]({data:[]});await second;assert.ok(b.innerHTML.includes('Exercício Extra do Dia'));
 console.log('Passed: two dashboard tabs, left/right swipe, vertical-scroll and media exclusions, system edge gestures, extras only on dedicated page, no duplicate panels and rapid-navigation loading.');
})().catch(e=>{console.error(e);process.exitCode=1});
