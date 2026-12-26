import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('coach launcher links a data-free live page and leaves demonstration isolated',()=>{
 const source=readFileSync(new URL('../bodyscan-launch.js',import.meta.url),'utf8');
 assert.match(source,/\.\/bodyscan-lab\.html\?v=2\.1\.0/);
 assert.match(source,/target="_blank" rel="noopener noreferrer"/);
 assert.match(source,/Iniciar leitura Bluetooth/);
 assert.match(source,/sandbox="allow-scripts allow-modals"/);
 assert.match(source,/Demonstração/);
 const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
 assert.ok(sw.indexOf('url.pathname.endsWith("/bodyscan-lab.html")')<sw.indexOf('if(req.mode==="navigate")'));
});
