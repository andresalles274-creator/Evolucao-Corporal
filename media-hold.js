// Delegation keeps gestures working when a demonstration or extra video is redrawn.
export function createMediaHold({selector,authorized,onHold}){
 let controller,timer,start,target,suppressUntil=0;
 const cancel=()=>{clearTimeout(timer);timer=null;target=null;start=null;};
 function mount(root){
  controller?.abort();cancel();controller=new AbortController();
  const options={signal:controller.signal,capture:true};
  const find=e=>e.target?.closest?.(selector);
  const open=el=>{if(authorized()&&el?.isConnected){suppressUntil=Date.now()+1000;onHold(el);}};
  root.addEventListener('pointerdown',e=>{
   cancel();const el=find(e);
   if(!authorized()||!el||!e.isPrimary||e.button!==0)return;
   target=el;start={x:e.clientX,y:e.clientY};
   timer=setTimeout(()=>{const current=target;cancel();open(current);},650);
  },options);
  root.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>12)cancel();},options);
  for(const name of ['pointerup','pointercancel','scroll','dragstart'])root.addEventListener(name,cancel,options);
  root.addEventListener('contextmenu',e=>{const el=find(e);if(authorized()&&el){e.preventDefault();cancel();open(el);}},options);
  root.addEventListener('click',e=>{if(find(e)&&Date.now()<suppressUntil){e.preventDefault();e.stopPropagation();}},options);
  root.addEventListener('keydown',e=>{
   const el=find(e);
   if(authorized()&&el&&e.target===el&&(e.key==='Enter'||e.key===' '||e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))){e.preventDefault();cancel();open(el);}
  },options);
 }
 return {mount};
}
