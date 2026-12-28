// Primary destinations for student and coach workspaces.
export const COACH_STUDENT_ROUTES=new Set(["student","training","trainingDay","food","evolution","measures","photos","workouts","hormones","coach","studentSettings"]);
export const STUDENT_WORKSPACE_ROUTES=new Set(["home","extras","training","trainingDay","food","evolution","measures","photos","workouts","hormones","profile","adipometry","more","checkin"]);
export function isStudentPanelRoute(route,isCoach=false){return route==="evolution"||route===(isCoach?"student":"home");}
export function workspaceSection(route,isCoach=false){
 if(["training","trainingDay","workouts"].includes(route))return "training";
 if(route==="food")return "food";
 if(["evolution","measures","photos","adipometry","coach"].includes(route))return isCoach?"student":"home";
 if(["hormones","profile","more","checkin","extras","studentSettings"].includes(route))return isCoach?"studentSettings":"more";
 return isCoach?"student":"home";
}
export function workspaceNavigation({route,isCoach,hasStudent}){
 if(isCoach?(!hasStudent||!COACH_STUDENT_ROUTES.has(route)):!STUDENT_WORKSPACE_ROUTES.has(route))return "";
 const current=workspaceSection(route,isCoach);
 const entries=[
 ["training",isCoach?"Treino":"Meu treino","✦",true],
 ["food",isCoach?"Dieta":"Minha dieta","◉",true],
 [isCoach?"student":"home","Painel","⌂",false],
 [isCoach?"studentSettings":"more","Dados e acesso","≡",false]
 ];
 return '<nav class="workspace-navigation" aria-label="'+(isCoach?'Seções do aluno':'Meu acompanhamento')+'">'+entries.map(([value,label,icon,primary])=>'<button type="button" data-workspace-route="'+value+'" class="workspace-tab'+(primary?' workspace-primary':'')+'"'+(value===current?' aria-current="page"':'')+'><span class="workspace-icon" aria-hidden="true">'+icon+'</span><span>'+label+'</span></button>').join('')+'</nav>';
}
