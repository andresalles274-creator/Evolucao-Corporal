const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const assert=require('node:assert/strict');
const src=readFileSync('app.js','utf8');
const context={esc:String,isCoach:true,user:{id:'coach'},selectedDemoGender:()=> 'female',exerciseImage:()=>'<img>',validExerciseMediaUrl:u=>/^https:\/\//.test(u||'')};
const rendering=src.slice(src.indexOf('function exerciseMotion('),src.indexOf('async function uploadExerciseMedia('));
runInNewContext(src.slice(src.indexOf('function videoEmbed('),src.indexOf('function selectedDemoGender('))+rendering+';this.panel=exerciseDemoPanel;this.editor=coachExerciseUploadEditor;',Object.assign(context,{youtubeEmbed:()=>''}));
const general='https://example.com/general.mp4',female='https://example.com/female.mp4';
let ex={id:'stiff',name:'Stiff',video_url:general,female_video_url:female,male_video_url:'https://example.com/male.mp4',thumbnail_url:'https://example.com/poster.png'};
let html=context.panel(ex);
assert.equal((html.match(/<video /g)||[]).length,1);assert.ok(html.includes(female));assert.ok(!html.includes(general));
html=context.panel({...ex,female_video_url:null});assert.equal((html.match(/<video /g)||[]).length,1);assert.ok(html.includes(general));
const uploaded='https://gfwdfskjoiyfrbqntkou.supabase.co/storage/v1/object/public/exercise-library-media/coach/stiff/new.mp4';
html=context.panel({...ex,video_url:uploaded,female_video_url:'https://pub-585d42eb1aa64a67aedf483ec328d3fe.r2.dev/exercise-videos/female/stiff.mp4'});assert.ok(html.includes(uploaded));assert.equal((html.match(/<video /g)||[]).length,1);
assert.match(context.editor(ex),/Remover vídeo/);assert.match(context.editor(ex,'image'),/Remover imagem/);
context.isCoach=false;assert.equal(context.editor(ex),'');context.isCoach=true;
const card=src.slice(src.indexOf('function trainingExerciseCard('),src.indexOf('async function addExercise('));
runInNewContext(card+';this.card=trainingExerciseCard;',Object.assign(context,{exById:()=>ex,exerciseGuide:()=>'',logsFor:()=>[]}));
html=context.card({exercise_id:'stiff',sets:4},0,null);assert.equal((html.match(/<video /g)||[]).length,1);assert.ok(!html.includes('exercise-upload-form'));assert.ok(!html.includes('data-remove-exercise-media'));
async function remove({kind='video',coach=true,confirm=true,error=false,missing=false}={}){
 const state={patch:null,renders:0};const current={...ex,instructions:'Keep cues'};const button={disabled:false};
 const db={from:()=>({update:patch=>{state.patch=patch;return {eq:()=>({select:()=>({maybeSingle:async()=>error?{error:{message:'offline'}}:{data:missing?null:{id:'stiff'}}})})}}})};
 const c={isCoach:coach,user:{id:'coach'},exById:()=>current,confirm:()=>confirm,supabase:db,window:{scrollY:10,scrollTo(){}},render:()=>state.renders++,requestAnimationFrame:f=>f(),toast(){},Date};
 runInNewContext(src.slice(src.indexOf('async function removeExerciseMedia('),src.indexOf('async function deleteExercise('))+';this.remove=removeExerciseMedia;',c);
 await c.remove('stiff',kind,button);return {...state,current,button};
}
(async()=>{
 let r=await remove();for(const key of ['video_url','male_video_url','female_video_url'])assert.equal(r.current[key],null);assert.equal(r.current.thumbnail_url,ex.thumbnail_url);assert.equal(r.current.instructions,'Keep cues');assert.equal(r.renders,1);
 r=await remove({kind:'image'});assert.equal(r.current.thumbnail_url,null);assert.equal(r.current.video_url,general);assert.equal(r.current.female_video_url,female);
 for(const args of [{coach:false},{confirm:false},{kind:'invalid'}]){r=await remove(args);assert.equal(r.patch,null);assert.equal(r.renders,0);}
 for(const args of [{error:true},{missing:true}]){r=await remove(args);assert.equal(r.current.video_url,general);assert.equal(r.renders,0);assert.equal(r.button.disabled,false);}
 console.log('Media replacement checks passed: single player, gender selection, general fallback, legacy uploads, coach controls, isolated removal, cancellation and failures.');
})().catch(e=>{console.error(e);process.exitCode=1});
