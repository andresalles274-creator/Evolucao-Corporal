import {strict as assert} from 'node:assert';
import {workspaceNavigation,workspaceSection,COACH_STUDENT_ROUTES,STUDENT_WORKSPACE_ROUTES} from '../student-workspace.mjs';
const student=workspaceNavigation({route:'home',isCoach:false,hasStudent:false});
const coach=workspaceNavigation({route:'student',isCoach:true,hasStudent:true});
for(const html of [student,coach]){
 assert.equal((html.match(/data-workspace-route=/g)||[]).length,5);
 assert(html.indexOf('data-workspace-route="training"')<html.indexOf('data-workspace-route="evolution"'));
 assert(html.indexOf('data-workspace-route="food"')<html.indexOf('data-workspace-route="evolution"'));
 assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
}
assert(student.includes('Meu treino')&&student.includes('Minha dieta'));
assert(coach.includes('Dados e acesso')&&!student.includes('Dados e acesso'));
assert(!workspaceNavigation({route:'home',isCoach:true,hasStudent:true}));
assert(!workspaceNavigation({route:'student',isCoach:true,hasStudent:false}));
assert.equal(workspaceSection('trainingDay'),'training');
assert.equal(workspaceSection('measures',true),'evolution');
assert.equal(workspaceSection('adipometry'),'evolution');
assert.equal(workspaceSection('checkin'),'more');
assert.equal(workspaceSection('hormones',true),'studentSettings');
assert(COACH_STUDENT_ROUTES.has('evolution')&&COACH_STUDENT_ROUTES.has('studentSettings'));
assert(STUDENT_WORKSPACE_ROUTES.has('more')&&STUDENT_WORKSPACE_ROUTES.has('checkin'));
assert(!STUDENT_WORKSPACE_ROUTES.has('studentSettings'));
console.log('Student/coach navigation, primary tabs, grouped routes and access separation passed.');
