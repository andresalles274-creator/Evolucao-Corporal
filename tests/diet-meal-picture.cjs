const assert=require('node:assert/strict');
const {readFileSync,existsSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const source=readFileSync('app.js','utf8');
const context={esc:value=>String(value).replace(/[&<>"']/g,'')};
runInNewContext(source.slice(source.indexOf('function dietMealBlocks('),source.indexOf('function food(')),context);
const photo=text=>context.dietMealPhoto(text)?.src||'';
const breakfast='Proteína — escolher 1: 3 ovos OU frango desfiado 80 g.\nCarboidrato — escolher 1: pão integral OU aveia.\nBanana.';
const lunch='REFEIÇÃO COMPLETA\nCarboidrato — escolher 1: arroz cozido OU macarrão OU batata.\nProteína — escolher 1: frango grelhado OU carne bovina OU peixe OU ovos.\nSalada e legumes.';
const snack='LANCHE PARA LEVAR\nCarboidrato — escolher 1: pão integral OU aveia.\nProteína — escolher 1: frango desfiado OU sardinha OU 2 ovos + queijo.';
const both=(a,b)=>'PLANTÃO DIURNO / FOLGA:\n'+a+'\n\nPLANTÃO NOTURNO (antes de sair para trabalhar):\n'+b;
for(const [text,filename] of [
 [breakfast,'pao-ovos-frutas'],[lunch,'arroz-frango'],[snack,'pao-frango'],
 ['LANCHE COM AVEIA\nBase: aveia + leite + whey + banana.\nCarboidrato alternativo: pão integral.','aveia-banana'],
 ['Aveia + banana + whey + iogurte natural.','iogurte-banana-aveia-whey'],
 ['Iogurte natural + banana + aveia.','aveia-banana-whey-iogurte'],
 ['Tilápia com mandioquinha.','peixe-mandioquinha'],
 ['Tilápia com batata-baroa.','peixe-mandioquinha'],
 ['Tilápia com batata inglesa.','peixe-batata'],
 ['Opção prática: 2 ovos + pão integral + banana.','pao-ovos-frutas'],
 ['Macarrão de arroz com frango e tomate.','macarrao-frango'],
 ['Macarrão com carne moída e molho de tomate.','macarrao-carne'],
 ['Arroz com carne bovina magra e salada.','arroz-carne'],
 ['Arroz com peixe OU frango.','arroz-peixe'],
 ['PROTEÍNA: patinho OU frango. CARBOIDRATO: arroz OU macarrão.','arroz-carne']
]){assert.ok(photo(text).endsWith(filename+'.jpg'),text);assert.ok(existsSync(photo(text)));}
assert.equal(photo('Pão sem ovos'),'');
assert.equal(photo('Batata com queijo'),'');
assert.equal(photo('Tilápia com mandioca'),'');
assert.equal(photo('Tilápia com batata-doce'),'');
assert.equal(context.dietMealBlocks(both(lunch,breakfast).replace(/\n/g,'\\n')).length,2);
assert.equal(photo(''),'');
for(const [a,b,expected] of [[lunch,breakfast,['arroz-frango','pao-ovos-frutas']],[snack,lunch,['pao-frango','arroz-frango']],[breakfast,lunch,['pao-ovos-frutas','arroz-frango']]]){
 const description=both(a,b);const blocks=context.dietMealBlocks(description);
 assert.equal(blocks.length,2);
 assert.deepEqual(Array.from(blocks,x=>photo(x.description).split('/').pop()),expected.map(x=>x+'.jpg'));
 const html=context.dietMealSections(description);
 assert.equal((html.match(/<img /g)||[]).length,2);
 assert.equal((html.match(/PLANTÃO DIURNO/g)||[]).length,1);
 assert.equal((html.match(/PLANTÃO NOTURNO/g)||[]).length,1);
 assert.ok(html.indexOf(expected[0]+'.jpg')<html.indexOf('PLANTÃO NOTURNO'));
 assert.ok(html.indexOf(expected[1]+'.jpg')>html.indexOf('PLANTÃO NOTURNO'));
}
assert.equal(context.dietMealBlocks('PLANTÃO DIURNO / FOLGA:\n'+lunch+'\n\nAPÓS O PLANTÃO NOTURNO (chegada em casa):\n'+snack).length,2);
assert.equal(context.dietMealPicture({title:'Arroz com frango'}),'');
console.log('Passed: distinct meal photos, first ingredient choices, full shift headings, inline rendering, no cross-shift leakage, local assets.');
