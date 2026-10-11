import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {projectDesignReading}=require('../../../src/ProjectDocuments/loadWorkspaceDocs.cjs');

test('design prose precedes nested topics; fenced headings and pseudocode stay in their own reading areas',()=>{
 const result=projectDesignReading([
  '# Design','实现文件：`UI ENV/src/ProjectDocuments/view.tsx`','描述 [契约][ref]。',
  '## 请求','请求正文','### 校验','```md','## 这不是主题','```','## 伪代码','```pseudo','run()','```',
  '## 失败','失败正文','[ref]: /contract',
 ].join('\n'));
 assert.equal(result.intro,'描述 [契约][ref]。\n\n[ref]: /contract');
 assert.deepEqual(result.sections.map(s=>s.title),['请求','失败']);
 assert.equal(result.sections[0].children[0].title,'校验');
 assert.match(result.sections[0].children[0].markdown,/## 这不是主题/);
 assert.match(result.sections[0].markdown,/\[ref\]: \/contract/);
 assert.doesNotMatch(JSON.stringify(result),/run\(\)|实现文件/);
});

test('legacy introduction heading is hidden while later same title remains a topic',()=>{
 const result=projectDesignReading('# Old\n## 简要描述\n旧描述\n## 细节\n正文\n## 简要描述\n另一个主题');
 assert.equal(result.intro,'旧描述');
 assert.deepEqual(result.sections.map(s=>s.title),['细节','简要描述']);
});

test('missing introductory prose cannot borrow the first topic or ownership metadata',()=>{
 const result=projectDesignReading('# Empty\n实现 Skill：`skill`\n## Detail\nBody');
 assert.equal(result.intro,'');assert.equal(result.sections[0].markdown,'Body');
});
