const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('media-hold.js','utf8');
function setup(coach=true){
 const root=new EventTarget(),timers=new Map(),opened=[];let next=0;
 const target={isConnected:true};target.closest=()=>target;
 const c={AbortController,Date,Math,setTimeout:f=>{timers.set(++next,f);return next;},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(source.replace('export function','function')+';this.create=createMediaHold;',c);
 const manager=c.create({selector:'[data-media]',authorized:()=>coach,onHold:el=>opened.push(el)});manager.mount(root);
 const emit=(name,props={},element=target)=>{
  const e=new Event(name,{cancelable:true});Object.defineProperty(e,'target',{value:element});Object.assign(e,{isPrimary:true,button:0,clientX:0,clientY:0,...props});root.dispatchEvent(e);return e;
 };
 const hold=()=>{for(const [id,f] of timers){timers.delete(id);f();}};
 return {root,target,manager,emit,hold,opened};
}
let t=setup();t.emit('pointerdown');t.emit('pointerup');t.hold();assert.equal(t.opened.length,0);
assert.equal(t.emit('click').defaultPrevented,false,'short clicks keep playback behavior');
for(const name of ['pointercancel','scroll','dragstart']){t=setup();t.emit('pointerdown');t.emit(name);t.hold();assert.equal(t.opened.length,0);}
t=setup();t.emit('pointerdown');t.emit('pointermove',{clientY:20});t.hold();assert.equal(t.opened.length,0);
t=setup();t.emit('pointerdown');t.hold();assert.equal(t.opened.length,1);assert.ok(t.emit('click').defaultPrevented,'hold must not also activate play');
t=setup();t.emit('pointerdown');t.manager.mount(t.root);t.hold();assert.equal(t.opened.length,0,'navigation cancels hold');
t=setup();t.emit('contextmenu');assert.equal(t.opened.length,1);
t=setup();t.emit('keydown',{key:'Enter'});assert.equal(t.opened.length,1);
t=setup();const nested={closest:()=>t.target};t.emit('pointerdown',{},nested);t.hold();assert.equal(t.opened.length,1,'images and videos inside the wrapper are recognized');
t=setup(false);t.emit('pointerdown');t.hold();t.emit('contextmenu');t.emit('keydown',{key:'Enter'});assert.equal(t.opened.length,0);
t=setup();t.emit('pointerdown',{isPrimary:false});t.hold();assert.equal(t.opened.length,0,'multitouch must not open editor');
console.log('Passed: coach-only media hold, short-tap playback, movement/scroll cancellation, dynamic descendants, keyboard access, navigation cleanup and no accidental click after hold.');
