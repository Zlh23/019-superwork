import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {projectDesignReading}=require('../../../src/ProjectDocuments/loadWorkspaceDocs.cjs');

test('Aspect projects only Feature cards; fenced headings and pseudocode stay in their own reading areas',()=>{
 const result=projectDesignReading([
  '# Design','实现文件：`UI ENV/src/ProjectDocuments/view.tsx`','描述 [契约][ref]。',
  '## 请求','请求正文','### 校验','```md','## 这不是主题','```','## 伪代码','```pseudo','run()','```',
  '## 失败','失败正文','[ref]: /contract',
 ].join('\n'));
 assert.deepEqual(Object.keys(result), ['features']);
 assert.doesNotMatch(JSON.stringify(result), /描述 \[契约\]/);
 assert.deepEqual(result.features.map(s=>s.title),['请求','失败']);
 assert.equal(result.features[0].children[0].title,'校验');
 assert.match(result.features[0].children[0].markdown,/## 这不是主题/);
 assert.match(result.features[0].markdown,/\[ref\]: \/contract/);
 assert.doesNotMatch(JSON.stringify(result),/run\(\)|实现文件/);
});

test('deprecated brief heading is retained as ordinary content',()=>{
 const result=projectDesignReading('# Old\n## 简要描述\n旧描述\n## 细节\n正文\n## 简要描述\n另一个主题');
 assert.deepEqual(result.features.map(s=>s.title),['简要描述','细节','简要描述']);
});

test('missing introductory prose cannot borrow the first topic or ownership metadata',()=>{
 const result=projectDesignReading('# Empty\n实现 Skill：`skill`\n## Detail\nBody');
 assert.equal(result.features[0].markdown,'Body');
});


test('Aspect omits introductory prose and explicit introduction sections without hiding Feature cards',()=>{
 const result=projectDesignReading('# Aspect\n旧开头简述\n## 简介\n简介正文\n### 简介子项\n说明\n## 成功目标与实现牵引\n实际卡片正文\n### 实现约束\n约束正文');
 assert.deepEqual(result.features.map(feature=>feature.title),['成功目标与实现牵引']);
 assert.equal(result.features[0].markdown,'实际卡片正文');
 assert.equal(result.features[0].children[0].title,'实现约束');
 assert.doesNotMatch(JSON.stringify(result),/旧开头简述|简介正文|简介子项/);
});

test('an Aspect containing only introductory prose does not invent a Feature',()=>{
 assert.deepEqual(projectDesignReading('# Aspect\n旧开头简述\n## 简介\n简介正文'),{features:[]});
});
