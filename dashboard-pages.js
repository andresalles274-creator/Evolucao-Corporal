export function dashboardTabs(route){
 if(!["home","extras"].includes(route))return "";
 return '<div class="dashboard-tabs" role="tablist" aria-label="Páginas do painel">'+
 [['home','Início'],['extras','Exercícios extras']].map(([value,label])=>'<button type="button" role="tab" id="dashboard-tab-'+value+'" aria-controls="content" aria-selected="'+String(route===value)+'" data-dashboard-tab="'+value+'">'+label+'</button>').join('')+
 '</div><p class="dashboard-swipe-hint" aria-hidden="true">'+(route==='home'?'Deslize para a esquerda ←':'→ Deslize para a direita')+'</p>';
}

export function createDashboardSwipe({window:win,read,onNavigate}){
 let controller,start=null;
 function mount(root){
  controller?.abort();controller=new AbortController();start=null;
  const options={signal:controller.signal,passive:true};
  root.addEventListener('touchstart',e=>{
   start=null;
   const page=read(),surface=e.target?.closest?.('[data-dashboard-page]');
   if(!['home','extras'].includes(page)||surface?.dataset.dashboardPage!==page||e.touches.length!==1||root.querySelector('dialog[open]'))return;
   // Media controls, forms, horizontal tables and system edge gestures keep their own behavior.
   if(e.target.closest('button,a,input,textarea,select,video,iframe,table,[contenteditable="true"],[data-no-swipe]'))return;
   const t=e.touches[0];
   if(t.clientX<=28||t.clientX>=win.innerWidth-28)return;
   start={page,x:t.clientX,y:t.clientY,time:Date.now()};
  },options);
  root.addEventListener('touchend',e=>{
   const first=start;start=null;
   if(!first||read()!==first.page||e.touches?.length||!e.changedTouches?.length||root.querySelector('dialog[open]'))return;
   const t=e.changedTouches[0],dx=t.clientX-first.x,dy=t.clientY-first.y;
   if(Date.now()-first.time>1200||Math.abs(dx)<70||Math.abs(dx)<=Math.abs(dy)*1.6)return;
   if(first.page==='home'&&dx<0)onNavigate('extras');
   else if(first.page==='extras'&&dx>0)onNavigate('home');
  },options);
  root.addEventListener('touchcancel',()=>{start=null;},options);
 }
 return {mount};
}
