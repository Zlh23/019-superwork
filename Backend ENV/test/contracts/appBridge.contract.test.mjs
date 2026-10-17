import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {loadProject} from '../../src/Workspace/loadProject.ts';
const require=createRequire(import.meta.url);const {parse}=require('yaml');const Ajv=require('ajv/dist/2020');
test('real Alpha 1.1 snapshot satisfies the document-only wire contract',()=>{
 const spec=parse(fs.readFileSync(new URL('../../../.Alpha_Workspace/bridge/app-bridge.openapi.yaml',import.meta.url),'utf8'));
 assert.deepEqual(Object.keys(spec.paths),['/api/projects','/api/project']);
 const validate=new Ajv({strict:false}).compile({$ref:'#/components/schemas/ProjectSnapshot',components:spec.components});
 const result=loadProject('010-my-ai-workspace');assert.equal(result.status,200);
 assert.ok(validate(result.body),JSON.stringify(validate.errors));
 assert.equal('Compiler' in spec.components.schemas,false);
});
