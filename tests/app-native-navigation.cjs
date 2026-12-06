const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync('app-navigation.js','utf8').replace('export function','function');
const home=()=>({route:'home',studentId:null,dayId:null});
const screen=(route,studentId=null,dayId=null)=>({route,studentId,dayId});
const clone=x=>JSON.parse(JSON.stringify(x));
function setup(){
 const win=new EventTarget(),entries=[null];let index=0;
 const history={scrollRestoration:'auto',get state(){return entries[index];},replaceState(state){entries[index]=clone(state);},pushState(state){entries.splice(++index);entries[index]=clone(state);},back(){if(index>0){index--;win.dispatchEvent(new Event('popstate'));}},forward(){if(index<entries.length-1){index++;win.dispatchEvent(new Event('popstate'));}}};
 win.history=history;
 const state={owner:'coach:1',screen:home()},restored=[];
 const c={};vm.runInNewContext(code+';this.create=createAppNavigation;',c);
 const nav=c.create({window:win,read:()=>state.owner?clone(state):null,restore:next=>{state.screen=clone(next);restored.push(next);nav.sync();}});
 nav.sync();
 return {win,history,entries,state,restored,nav,go:next=>{state.screen=next;nav.sync();}};
}
(async()=>{
 let t=setup();assert.equal(t.entries.length,1);assert.equal(t.history.scrollRestoration,'manual');assert.equal(t.nav.back(),false,'root must allow normal device exit');
 t.go(screen('student','A'));t.go(screen('training','A'));t.go(screen('trainingDay','A','day-1'));t.go(screen('food','A'));
 assert.equal(t.entries.length,5);
 t.nav.sync();t.nav.sync();assert.equal(t.entries.length,5,'saves and data refreshes must not add history');
 t.history.back();assert.deepEqual(t.state.screen,screen('trainingDay','A','day-1'));
 t.history.back();assert.deepEqual(t.state.screen,screen('training','A'));
 t.history.forward();assert.deepEqual(t.state.screen,screen('trainingDay','A','day-1'));
 assert.equal(t.nav.back(),true);assert.deepEqual(t.state.screen,screen('training','A'),'app back uses the same stack');
 t.go(screen('food','B'));t.history.back();assert.deepEqual(t.state.screen,screen('training','A'),'returning to another student restores their context');
 t.go(screen('photos','A'));assert.equal(t.entries.length,4,'new navigation discards forward branch');
 t.state.screen=home();const length=t.entries.length;t.nav.replace(home());t.nav.sync();assert.equal(t.entries.length,length,'invalid/archived destinations must be replaced, not pushed repeatedly');
 t.state.owner='student:2';t.state.screen=home();t.nav.sync();t.go(screen('food'));t.history.back();t.history.back();
 assert.deepEqual(t.state.screen,home(),'old coach/account entries must not open student screens');
 t.state.owner=null;t.nav.sync();const count=t.restored.length;t.history.back();assert.equal(t.restored.length,count,'signed-out sessions must not restore protected routes');
 // The app restores the selected day together with a student's asynchronous load.
 const app=fs.readFileSync('app.js','utf8'),chosen=[];
 const c={navigationSnapshot:()=>({}),isCoach:true,selectedStudentId:'B',STUDENT_ROUTES:new Set(['trainingDay','training','student']),data:{students:[{user_id:'A'}]},route:'home',selectedTrainingDayId:null,document:{querySelectorAll:()=>[],body:{classList:{remove(){}}}},chooseStudent:async(...args)=>chosen.push(args),render(){},Event};
 vm.runInNewContext(app.slice(app.indexOf('async function restoreNavigationScreen('),app.indexOf('const appNavigation=')),c);
 await c.restoreNavigationScreen(screen('trainingDay','A','day-1'));assert.deepEqual(chosen[0],['A','trainingDay','day-1']);
 c.isCoach=false;await c.restoreNavigationScreen(screen('clinical','A'));assert.equal(c.route,'home','students cannot restore coach-only sections');
 await c.restoreNavigationScreen(screen('extras'));assert.equal(c.route,'extras');
 await c.restoreNavigationScreen(home());assert.equal(c.route,'home');assert.equal(c.dashboardTransition,'dashboard-slide-right');
 console.log('Passed: native back/forward, shared app-back stack, no history on saves, student/day restoration, forward-branch replacement, account isolation and normal exit at home.');
})().catch(e=>{console.error(e);process.exitCode=1});
