import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {workspaceNavigation,workspaceSection,isStudentPanelRoute,COACH_STUDENT_ROUTES,STUDENT_WORKSPACE_ROUTES} from '../student-workspace.mjs';
const student=workspaceNavigation({route:'home',isCoach:false,hasStudent:false});
const coach=workspaceNavigation({route:'student',isCoach:true,hasStudent:true});
for(const html of [student,coach]){
 assert.equal((html.match(/data-workspace-route=/g)||[]).length,4);
 assert(html.indexOf('data-workspace-route="training"')<html.indexOf('Dados e acesso'));
 assert(html.indexOf('data-workspace-route="food"')<html.indexOf('Dados e acesso'));
 assert(!html.includes('data-workspace-route="evolution"'));
 assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
 assert(html.includes('>Painel<')&&html.includes('Dados e acesso'));
}
assert(student.includes('Meu treino')&&student.includes('Minha dieta'));
assert(!workspaceNavigation({route:'home',isCoach:true,hasStudent:true}));
assert(!workspaceNavigation({route:'student',isCoach:true,hasStudent:false}));
assert.equal(workspaceSection('trainingDay'),'training');
assert.equal(workspaceSection('measures',true),'student');
assert.equal(workspaceSection('adipometry'),'home');
assert.equal(workspaceSection('checkin'),'more');
assert.equal(workspaceSection('hormones',true),'studentSettings');
assert(isStudentPanelRoute('student',true)&&isStudentPanelRoute('home',false));
assert(isStudentPanelRoute('evolution',true)&&isStudentPanelRoute('evolution',false));
assert(!isStudentPanelRoute('home',true)&&!isStudentPanelRoute('training',false));
assert(COACH_STUDENT_ROUTES.has('evolution')&&COACH_STUDENT_ROUTES.has('studentSettings'));
assert(STUDENT_WORKSPACE_ROUTES.has('more')&&STUDENT_WORKSPACE_ROUTES.has('checkin'));
assert(!STUDENT_WORKSPACE_ROUTES.has('studentSettings'));
// Exercise the actual shared HTML renderer with a synthetic, non-personal profile.
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const panelSource=app.slice(app.indexOf('function studentDashboard(){'),app.indexOf('function studentMore(){'));
for(const isCoach of [false,true]){
 const fixture={user_id:'test-student',full_name:'Aluno de teste',age:30,height_cm:170,gender:'female',goal:'Objetivo de teste'};
 const context={isCoach,selectedStudentId:isCoach?'test-student':null,selectedStudentProfile:isCoach?fixture:null,profile:isCoach?{full_name:'Coach de teste'}:fixture,
 user:{id:isCoach?'test-coach':'test-student'},data:{measurements:[],training_plans:[{is_active:true}],diet_plans:[{is_active:true}]},loadErrors:{},
 selectedStudentName:()=>fixture.full_name,studentInitials:()=> 'AT',studentDayCheckins:()=>[],last:a=>a[0],esc:v=>String(v??''),fmt:v=>String(v),pageBack:()=>'',coachLoadWarning:()=>'',coachStudentAttendance:()=>'<div>Frequência</div>',activityTimeline:()=>'',history:()=>''};
 const html=runInNewContext(panelSource+'\nstudentPanel()',context);
 assert(html.includes('Aluno de teste')&&html.includes('170 cm'));
 assert(html.includes('premium-brand workspace-brand')&&html.includes('./coach-a-neon.svg'));
 assert.equal((html.match(/id="bodyScanRecords"/g)||[]).length,1);
 assert(html.indexOf('Fotos de evolução')<html.indexOf('id="bodyScanRecords"'));
 assert(html.includes('data-go="photos"')&&html.includes('data-go="'+(isCoach?'coach':'adipometry')+'"'));
 assert(html.includes('data-go="measures"')&&html.includes('id="chart"'));
 assert(!html.includes('Coach de teste'));
}
assert(app.includes('route==="measures"||isStudentPanelRoute(route,isCoach)'));
assert(app.includes('await chooseStudent(row.user_id,"student")'));
console.log('Painéis unificados, marca compartilhada, rotas, acesso e retorno BodyScan: OK.');
