import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackendServer} from '../../src/Gateway/server.ts';
async function server(t) {
 const app=createBackendServer();await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>app.close(resolve)));
 return `http://127.0.0.1:${app.address().port}`;
}
test('Alpha 1.1 exposes only project catalog and document snapshots',async t=>{
 const origin=await server(t);
 const catalog=await fetch(origin+'/api/projects');assert.equal(catalog.status,200);assert.ok((await catalog.json()).projects.includes('010-my-ai-workspace'));
 const response=await fetch(origin+'/api/project?name=010-my-ai-workspace');assert.equal(response.status,200);
 const body=await response.json();assert.equal(body.version,'Alpha 1.1');assert.deepEqual(body.errors,[]);
 assert.deepEqual(body.environments.map(env=>env.name),['Backend ENV','UI ENV']);
 for(const field of ['source','ir','hasFlow','callStructure','testTree','sourceAnnotations'])assert.equal(field in body,false);
 for(const route of ['/api/mcp','/api/annotations','/api/project/updates'])assert.equal((await fetch(origin+route)).status,404);
 const projection=await fetch(origin+'/api/project',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({viewKind:'stageMap'})});assert.equal(projection.status,405);
});
test('document routes reject invalid names and report missing projects',async t=>{
 const origin=await server(t);
 assert.equal((await fetch(origin+'/api/project?name=..')).status,400);
 assert.equal((await fetch(origin+'/api/project?name=missing-alpha-project')).status,404);
});
