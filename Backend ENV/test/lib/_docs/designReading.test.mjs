import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {projectDesignReading}=require('../../../src/ProjectDocuments/loadWorkspaceDocs.cjs');

test('Aspect reading maps each second-level heading to a Feature Group and list items to Features',()=>{
 const result=projectDesignReading([
  '# Design','实现文件：`UI ENV/src/ProjectDocuments/view.tsx`','Aspect intro prose is not a Feature.',
  '## Workspace selection','- Users can select a project workspace.','- The selected workspace remains visible.',
  '### Not a group','- This nested list item is not a Feature.',
  '## Interface reading','1. Users can open an interface README.','2. The README renders as Markdown.',
  '```md','## Fenced heading','- Fenced content is ignored.','```',
  '## 伪代码','```pseudo','run()','```','## Source ownership','- Every source file belongs to an Aspect.',
 ].join('\n'));
 assert.deepEqual(result,{featureGroups:[
  {title:'Workspace selection',features:['Users can select a project workspace.','The selected workspace remains visible.']},
  {title:'Interface reading',features:['Users can open an interface README.','The README renders as Markdown.']},
  {title:'Source ownership',features:['Every source file belongs to an Aspect.']},
 ]});
});

test('Aspect reading ignores introductions, free prose, old nested headings, and interface metadata',()=>{
 const result=projectDesignReading([
  '# Aspect','intro prose','## 简介','intro section','## Product behavior','Free prose is not a Feature.',
  '实现 Interface：`read(left, right)`','### Nested heading','- Nested headings do not create Features.',
  '- Users can read the project description.',
 ].join('\n'));
 assert.deepEqual(result,{featureGroups:[{title:'Product behavior',features:['Users can read the project description.']}]});
});

test('an Aspect without Feature Groups returns an empty group list',()=>{
 assert.deepEqual(projectDesignReading('# Aspect\nintro prose\n## 简介\nintro section'),{featureGroups:[]});
});
