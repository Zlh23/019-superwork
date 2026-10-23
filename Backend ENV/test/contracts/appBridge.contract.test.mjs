import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {loadProject} from '../../src/Workspace/loadProject.ts';
import {listProjectTags, loadProjectAtTag} from '../../src/Workspace/projectHistory.ts';
const require=createRequire(import.meta.url);const {parse}=require('yaml');const Ajv=require('ajv/dist/2020');
test('current project snapshot and history satisfy the App Bridge wire contract',()=>{
 const spec=parse(fs.readFileSync(new URL('../../../.Alpha_Workspace/bridge/app-bridge.openapi.yaml',import.meta.url),'utf8'));
 assert.deepEqual(Object.keys(spec.paths),['/api/projects','/api/project','/api/project/tags','/api/project/compare','/api/project/source-diff','/api/project/source','/api/demo/tags','/api/demo/compare']);
 const validate=new Ajv({strict:false}).compile({$ref:'#/components/schemas/ProjectSnapshot',components:spec.components});
 const result=loadProject('010-my-alpha-workspace');assert.equal(result.status,200);
 assert.ok(validate(result.body),JSON.stringify(validate.errors));
 const tags=listProjectTags('010-my-alpha-workspace');assert.equal(tags.status,200);
 const validateTags=new Ajv({strict:false}).compile({$ref:'#/components/schemas/ProjectTagCatalog',components:spec.components});
 assert.ok(validateTags(tags.body),JSON.stringify(validateTags.errors));
 assert.equal(tags.body.tags.includes('alpha-1.5.000'),false,'unsupported older Alpha schemas are not offered for comparison');
 for (const tag of tags.body.tags) {
  const historical=loadProjectAtTag('010-my-alpha-workspace',tag);assert.equal(historical.status,200);
  assert.ok(validate(historical.body),JSON.stringify(validate.errors));
 }
 assert.equal('Compiler' in spec.components.schemas,false);
});
