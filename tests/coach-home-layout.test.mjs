import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const coachHome=app.slice(app.indexOf('function coachHome(){'),app.indexOf('const billingPlanLabels='));
for(const active of [null,{user_id:'test-student',full_name:'Aluno de teste'}]){
 const html=runInNewContext(coachHome+'\ncoachHome()', {
  selectedStudentProfile:active,data:{students:active?[active]:[]},latestActivityDate:()=>null,
  studentInitials:()=> 'AT',esc:v=>String(v??''),fmt:v=>String(v),coachQuickActions:()=>'',coachAttendanceOverview:()=>'<div>Treinos concluídos</div>',studentList:()=>'',activityTimeline:()=>''
 });
 assert.equal((html.match(/id="daily-checkin-host"/g)||[]).length,1);
 assert(html.indexOf('Treinos concluídos')<html.indexOf('<h2>Alunos</h2>'));
 assert(html.indexOf('<h2>Alunos</h2>')<html.indexOf('id="daily-checkin-host"'));
 assert(html.endsWith('<div id="daily-checkin-host"></div>'));
 if(active){assert.equal((html.match(/Abrir ficha completa/g)||[]).length,1);assert(html.indexOf('Últimos registros')<html.indexOf('id="daily-checkin-host"'));}
}
const ui=readFileSync(new URL('../ui-neon-v11.js',import.meta.url),'utf8');
assert(!ui.includes("b.textContent='Ver perfil"));
assert(ui.includes("q('.featured-profile',featured)?.remove()"));
assert(app.includes('route==="checkin"&&!isCoach?'));
console.log('Coach: check-in após alunos e registros; botão de ficha única; rota do check-in do aluno preservada.');
