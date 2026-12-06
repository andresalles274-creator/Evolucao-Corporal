const MARKER="evolucao-navigation-v1";
const key=screen=>JSON.stringify(screen);

// Keep each section in the browser's own history. Android Back and edge gestures
// then use the same route stack as the app's Back controls, without swipe handlers.
export function createAppNavigation({window:win,read,restore}){
 let owner=null,current=null,revision=0;
 const state=()=>win.history.state?.[MARKER];
 const write=(method,screen,depth)=>win.history[method]({...(win.history.state||{}),[MARKER]:{owner,screen,depth}},"");
 function sync(){
  const snapshot=read();
  if(!snapshot){if(owner!==null)revision++;owner=null;current=null;return;}
  const screen=snapshot.screen,next=key(screen);
  if(owner!==snapshot.owner||current===null){
   owner=snapshot.owner;current=next;revision++;
   write("replaceState",screen,0);
   if("scrollRestoration" in win.history)win.history.scrollRestoration="manual";
   return;
  }
  if(current===next)return; // Saving or refreshing data is not navigation.
  const previous=state();
  current=next;revision++;
  write("pushState",screen,previous?.owner===owner&&Number.isInteger(previous.depth)?previous.depth+1:1);
 }
 win.addEventListener("popstate",()=>{
  const snapshot=read();if(!snapshot)return;
  const entry=state();owner=snapshot.owner;
  const request=++revision,activeOwner=owner;
  // Do not restore another signed-in account's section or selected student.
  const screen=entry?.owner===owner?entry.screen:{route:"home",studentId:null,dayId:null};
  current=key(screen);
  if(entry?.owner!==owner)write("replaceState",screen,0);
  void (async()=>{
   try{await restore(screen);}
   catch{
    if(request!==revision||read()?.owner!==activeOwner)return;
    const home={route:"home",studentId:null,dayId:null};
    current=key(home);write("replaceState",home,0);await restore(home);
   }
  })();
 });
 function back(){
  const snapshot=read(),entry=state();
  if(!snapshot||entry?.owner!==snapshot.owner||entry.depth<=0)return false;
  win.history.back();return true;
 }
 function replace(screen){
  const snapshot=read();if(!snapshot)return;
  owner=snapshot.owner;current=key(screen);revision++;
  const previous=state();
  write("replaceState",screen,previous?.owner===owner&&Number.isInteger(previous.depth)?previous.depth:0);
 }
 return {sync,back,replace};
}
