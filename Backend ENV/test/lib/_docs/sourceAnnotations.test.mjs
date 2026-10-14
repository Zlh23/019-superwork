import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {
  collectCompilationFiles,
  computeSourceRevision,
  parseSourceAnnotations,
  stripAnnotationFences,
} = require('../../../src/ProjectDocuments/sourceAnnotations.cjs');
const { loadProjectSource } = require('../../../src/ProjectDocuments/loadProjectSource.cjs');
const { readProject } = require('../../../src/ProjectDocuments/readProject.cjs');

// 有效 fixture：Project 声明 TestEnv 与 bridge App；Domain 内部设计贡献伪代码体。
const PROJECT = [
  '# Test Project',
  '',
  '```controlled-flow',
  'project: Test Project',
  '',
  'declare environment TestEnv',
  '',
  'import bridge App [[bridge/_TestBridge.md]]',
  '',
  'stage_marker_PROJECT',
  '```',
  '',
].join('\n');
const ENV_DOC = [
  '# Test Env',
  '',
  '```controlled-flow',
  'declare environment TestEnv',
  '  env_marker_ENV',
  '```',
  '',
].join('\n');
const BRIDGE_DOC = [
  '# Test Bridge',
  '',
  '```controlled-flow',
  'declare bridge App',
  '  bridge_marker_BRIDGE',
  '```',
  '',
].join('\n');
const DOMAIN_MAIN = [
  '# Test Domain',
  '',
  '```controlled-flow',
  'domain TestDomain',
  '  doThing()',
  '```',
  '',
].join('\n');

function annotationBlock(records, version = 1) {
  const lines = [`version: ${version}`, 'annotations:'];
  for (const r of records) {
    lines.push(`  - key: ${r.key}`);
    if (r.title) lines.push(`    title: ${r.title}`);
    lines.push(`    message: ${r.message}`);
    lines.push(`    anchorText: ${r.anchorText}`);
    lines.push(`    kind: ${r.kind}`);
    lines.push(`    severity: ${r.severity}`);
    lines.push(`    placement: ${r.placement}`);
    if (r.solutions) {
      lines.push('    solutions:');
      for (const s of r.solutions) {
        lines.push(`      - id: ${s.id}`);
        lines.push(`        title: ${s.title}`);
        if (s.description) lines.push(`        description: ${s.description}`);
      }
    } else {
      lines.push('    solutions: []');
    }
    lines.push(`    selectedSolutionId: ${r.selectedSolutionId ?? 'null'}`);
  }
  return '```workspace-annotations\n' + lines.join('\n') + '\n```\n';
}

function fixture(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'source-annotations-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return dir;
}

// 在 markdown 首个一级标题后插入 marker+anchor 行，并在文件末尾追加 YAML block。
function annotated(markdown, markerKey, anchorLine, records) {
  const lines = markdown.split('\n');
  const h1 = lines.findIndex((l) => l.startsWith('# '));
  lines.splice(h1 + 2, 0, `<!-- workspace-annotation: ${markerKey} -->`, anchorLine);
  return lines.join('\n') + '\n' + annotationBlock(records);
}

const VALID_RECORD = (key, anchorText, extra = {}) => ({
  key,
  message: '批注正文',
  anchorText,
  kind: 'debug',
  severity: 'suggestion',
  placement: 'auto',
  solutions: [{ id: 'fix-a', title: '方案A' }],
  selectedSolutionId: null,
  ...extra,
});

test('固定装配集合只含 Project/Bridge/Environment 与贡献伪代码体的 Domain 文件；不扫描测试与其他 Markdown', (t) => {
  const dir = fixture(t, {
    '__Project.md': PROJECT,
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
    '_TestEnv/TestDomain/TestDomain.md': DOMAIN_MAIN,
    '_TestEnv/TestDomain/design-a.md': '# 设计A\n\n```pseudo\n$ 步骤A\n```\n',
    '_TestEnv/TestDomain/design-b.md': '# 设计B\n\n无伪代码正文\n',
    'test/_TestEnv.md': '# 测试文档\n\n不应扫描\n',
  });
  const rels = collectCompilationFiles(dir).map((f) => f.rel);
  assert.deepEqual(rels, [
    'bridge/_TestBridge.md',
    '_TestEnv/_TestEnv.md',
    '_TestEnv/TestDomain/design-a.md',
    '__Project.md',
  ]);
});

test('正例：单文件多 marker/record 配对，UTF-8 半开字节区间逐字节正确', (t) => {
  const anchor1 = '保存失败时旧集合保持不变。';
  const anchor2 = '第二处批注原文。';
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'k-一', anchor1, [VALID_RECORD('k-一', anchor1)]),
    '_TestEnv/_TestEnv.md': annotated(ENV_DOC, 'k-two', anchor2, [VALID_RECORD('k-two', anchor2)]),
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotationDiagnostics, []);
  assert.equal(sourceAnnotations.length, 2);
  const byFile = Object.fromEntries(sourceAnnotations.map((a) => [a.sourceFile, a]));
  const a1 = byFile['__Project.md'];
  assert.equal(a1.key, 'k-一');
  const raw1 = fs.readFileSync(path.join(dir, '__Project.md'));
  assert.equal(raw1.subarray(a1.markerRange.startByte, a1.markerRange.endByte).toString('utf8'), '<!-- workspace-annotation: k-一 -->');
  assert.equal(raw1.subarray(a1.anchorRange.startByte, a1.anchorRange.endByte).toString('utf8'), anchor1);
  assert.ok(a1.anchorRange.startByte === a1.markerRange.endByte + 1, 'anchor 紧接 marker 行换行后');
  const a2 = byFile['_TestEnv/_TestEnv.md'];
  assert.equal(a2.key, 'k-two');
  const raw2 = fs.readFileSync(path.join(dir, '_TestEnv', '_TestEnv.md'));
  assert.equal(raw2.subarray(a2.markerRange.startByte, a2.markerRange.endByte).toString('utf8'), '<!-- workspace-annotation: k-two -->');
  assert.equal(raw2.subarray(a2.anchorRange.startByte, a2.anchorRange.endByte).toString('utf8'), anchor2);
  assert.equal(a2.anchorText, anchor2);
  // 半开区间：区间长度等于 UTF-8 字节长度
  assert.equal(a2.anchorRange.endByte - a2.anchorRange.startByte, Buffer.byteLength(anchor2, 'utf8'));
  assert.equal(a2.record.message, '批注正文');
  assert.deepEqual(a2.record.solutions, [{ id: 'fix-a', title: '方案A' }]);
  assert.equal(a2.record.selectedSolutionId, null);
});

test('正例：Unicode anchor 的字节偏移按 UTF-8 计，record 字段完整解析', (t) => {
  const anchor = '中文 🎯 批注 — Unicode 校验';
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'ключ-1', anchor, [
      VALID_RECORD('ключ-1', anchor, { title: '标题', solutions: [{ id: 's1', title: 'T', description: 'D' }], selectedSolutionId: 's1' }),
    ]),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotationDiagnostics, []);
  assert.equal(sourceAnnotations.length, 1);
  const a = sourceAnnotations[0];
  const raw = fs.readFileSync(path.join(dir, '__Project.md'));
  assert.equal(raw.subarray(a.anchorRange.startByte, a.anchorRange.endByte).toString('utf8'), anchor);
  assert.equal(a.anchorText, anchor);
  assert.equal(a.record.title, '标题');
  assert.equal(a.record.selectedSolutionId, 's1');
});

test('空批注仍产生非空 sourceRevision；改任一受编译文件原始字节则修订变化', (t) => {
  const dir = fixture(t, {
    '__Project.md': PROJECT,
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const files = collectCompilationFiles(dir);
  assert.equal(files.length, 3);
  const r1 = computeSourceRevision(files);
  assert.match(r1, /^[0-9a-f]{64}$/);
  assert.deepEqual(parseSourceAnnotations(dir), { sourceAnnotations: [], sourceAnnotationDiagnostics: [] });
  fs.writeFileSync(path.join(dir, '_TestEnv', '_TestEnv.md'), ENV_DOC + 'x');
  const r2 = computeSourceRevision(files);
  assert.notEqual(r2, r1);
  // 相同内容重写不改变修订（内容指纹）
  fs.writeFileSync(path.join(dir, '_TestEnv', '_TestEnv.md'), ENV_DOC);
  assert.equal(computeSourceRevision(files), r1);
});

test('路径 framing 无歧义：字节相同但路径不同的文件集产生不同修订', (t) => {
  const dir = fixture(t, {
    '__Project.md': PROJECT,
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const files = collectCompilationFiles(dir);
  const r1 = computeSourceRevision(files);
  const swapped = [files[1], files[0], files[2]];
  assert.notEqual(computeSourceRevision(swapped), r1, '固定顺序进入指纹，顺序不同必须不同');
});

test('负例：跨文件重复 key 检出并带路径诊断，不返回部分有效模型', (t) => {
  const anchor = '同一 key 出现在两个文件。';
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'dup-key', anchor, [VALID_RECORD('dup-key', anchor)]),
    '_TestEnv/_TestEnv.md': annotated(ENV_DOC, 'dup-key', anchor, [VALID_RECORD('dup-key', anchor)]),
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotations, []);
  assert.equal(sourceAnnotationDiagnostics.length, 1);
  assert.match(sourceAnnotationDiagnostics[0], /^(_TestEnv\/_TestEnv\.md|__Project\.md)：marker key 项目内重复/);
  assert.ok(sourceAnnotationDiagnostics[0].includes('dup-key'));
});

test('负例：孤立 marker（无同文件 record）产生可定位诊断', (t) => {
  // marker 存在但该文件没有 workspace-annotations block -> 唯一诊断是配对缺失
  const dir = fixture(t, {
    '__Project.md': PROJECT.replace('# Test Project', '# Test Project\n\n<!-- workspace-annotation: orphan-marker -->\n原文行。'),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotations, []);
  assert.equal(sourceAnnotationDiagnostics.length, 1);
  assert.match(sourceAnnotationDiagnostics[0], /^__Project\.md：marker 缺少同文件 YAML record 配对：orphan-marker/);
});

test('负例：孤立 record（无同文件 marker）产生可定位诊断', (t) => {
  const dir = fixture(t, {
    '__Project.md': '# Test Project\n\n正文\n' + annotationBlock([VALID_RECORD('no-marker', 'x')]),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotations, []);
  assert.equal(sourceAnnotationDiagnostics.length, 1);
  assert.match(sourceAnnotationDiagnostics[0], /^__Project\.md：YAML record 孤立（无同文件 marker）：no-marker/);
});

test('负例：同文件重复 record key 检出，marker 无法唯一配对', (t) => {
  const anchor = '重复 key 的原文。';
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'dup-in-file', anchor, [VALID_RECORD('dup-in-file', anchor), VALID_RECORD('dup-in-file', anchor)]),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotations, []);
  const diags = sourceAnnotationDiagnostics.join('\n');
  assert.match(diags, /record key 重复：dup-in-file/);
  assert.match(diags, /record 与同文件重复 key 无法唯一配对：dup-in-file/);
});

test('负例：重复 workspace-annotations block 检出', (t) => {
  const anchor = '两个 YAML block。';
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'two-blocks', anchor, [VALID_RECORD('two-blocks', anchor)]) + annotationBlock([VALID_RECORD('two-blocks', anchor)]),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotations, []);
  assert.ok(sourceAnnotationDiagnostics.some((d) => d.startsWith('__Project.md：workspace-annotations YAML block 必须唯一')), sourceAnnotationDiagnostics.join('\n'));
});

test('负例：非法 YAML 与非法字段产生可定位诊断', (t) => {
  const dir = fixture(t, {
    '__Project.md': '# Test Project\n\n<!-- workspace-annotation: bad-yaml -->\n原文行。\n\n```workspace-annotations\nversion: 1\nannotations:\n  - key: [unclosed\n```\n',
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const r1 = parseSourceAnnotations(dir);
  assert.deepEqual(r1.sourceAnnotations, []);
  // YAML 解析失败级联：block 报错 + marker 无配对 record
  assert.equal(r1.sourceAnnotationDiagnostics.length, 2, r1.sourceAnnotationDiagnostics.join('\n'));
  assert.match(r1.sourceAnnotationDiagnostics[0], /^__Project\.md：workspace-annotations YAML 无法解析/);
  assert.match(r1.sourceAnnotationDiagnostics[1], /^__Project\.md：marker 缺少同文件 YAML record 配对：bad-yaml/);

  const dir2 = fixture(t, {
    '__Project.md': '# Test Project\n\n<!-- workspace-annotation: bad-field -->\n原文行。\n\n```workspace-annotations\nversion: 1\nannotations:\n  - key: bad-field\n    message: 正文\n    anchorText: 原文行。\n    kind: debug\n    severity: suggestion\n    placement: auto\n    solutions: []\n    selectedSolutionId: ghost\n    bogus: 1\n```\n',
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const r2 = parseSourceAnnotations(dir2);
  assert.deepEqual(r2.sourceAnnotations, []);
  const diags = r2.sourceAnnotationDiagnostics.join('\n');
  assert.match(diags, /^__Project\.md annotations\[0\]：未知字段 bogus/m);
  assert.doesNotMatch(diags, /selectedSolutionId 不在 solutions 中/);
});

test('ProjectDocuments 只检查选择字段结构；方案引用语义留给 DesignReview', (t) => {
  const anchor = '语义选择锚点。';
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'semantic-selection', anchor, [VALID_RECORD('semantic-selection', anchor, { selectedSolutionId: 'unknown-choice' })]),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const result = parseSourceAnnotations(dir);
  assert.deepEqual(result.sourceAnnotationDiagnostics, []);
  assert.equal(result.sourceAnnotations[0].record.selectedSolutionId, 'unknown-choice');
});

test('负例：anchorText 不再精确匹配 marker 后紧邻原文时报错', (t) => {
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'anchor-drift', '实际原文。', [VALID_RECORD('anchor-drift', '漂移后的原文。')]),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotations, []);
  assert.equal(sourceAnnotationDiagnostics.length, 1);
  assert.match(sourceAnnotationDiagnostics[0], /^__Project\.md：anchorText 与 marker 后紧邻原文不匹配：anchor-drift/);
});

test('装配 Controlled Flow source 不含 workspace-annotations YAML fence，字符串形状兼容', (t) => {
  const anchor = '装配前剔除 YAML block。';
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'strip-me', anchor, [VALID_RECORD('strip-me', anchor)]),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const source = loadProjectSource(dir);
  assert.ok(source.startsWith('```controlled-flow\n') && source.endsWith('\n```\n'));
  assert.ok(!source.includes('workspace-annotations'), `装配 source 不应含 YAML fence：${source}`);
  assert.ok(!source.includes('strip-me'), 'YAML block 内的 key 不应进入装配 source');
  // 固定顺序与既有内容保持
  const b = source.indexOf('bridge_marker_BRIDGE');
  const e = source.indexOf('env_marker_ENV');
  const p = source.indexOf('stage_marker_PROJECT');
  assert.ok(b >= 0 && e >= 0 && p >= 0 && b < e && e < p, `期望 Bridge→Environment→Project 顺序，实际 b=${b} e=${e} p=${p}`);
});

test('readProject 输出 sourceMap/sourceRoot 与批注源事实，且 source 为无 fence 字符串', (t) => {
  const anchor = 'readProject 组合源事实。';
  const dir = fixture(t, {
    '__Project.md': annotated(PROJECT, 'rp-key', anchor, [VALID_RECORD('rp-key', anchor, { selectedSolutionId: null })]),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const model = readProject(dir);
  assert.equal(typeof model.source, 'string');
  assert.ok(Array.isArray(model.sourceMap));
  assert.equal(model.sourceRoot, dir);
  assert.ok(!model.source.includes('workspace-annotations'));
  assert.match(model.sourceRevision, /^[0-9a-f]{64}$/);
  assert.deepEqual(model.sourceAnnotationDiagnostics, []);
  assert.equal(model.sourceAnnotations.length, 1);
  assert.equal(model.sourceAnnotations[0].key, 'rp-key');
  assert.equal(model.sourceAnnotations[0].sourceFile, '__Project.md');
});

test('真实 _docs：fenced/inline 示例 marker 是字面量，零批注零诊断', (t) => {
  const workspaceDocs = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../../_docs');
  const model = readProject(workspaceDocs);
  assert.match(model.sourceRevision, /^[0-9a-f]{64}$/, '真实项目必须有非空修订');
  // source-assembly.md 的示例 marker 位于顶层 ````md fenced 示例内，annotation-session.md 的
  // 占位 marker 是 inline code；两者都是语法示例字面量，不参与解析，也不产生诊断。
  assert.deepEqual(model.sourceAnnotations, []);
  assert.deepEqual(model.sourceAnnotationDiagnostics, []);
});

test('正例：fenced 示例与 inline code 占位被忽略，独立 active marker 仍解析且字节偏移不位移', (t) => {
  const anchor = '真实批注原文 🎯。';
  const dir = fixture(t, {
    '__Project.md': [
      '# Test Project',
      '',
      '示例（fenced 内 marker 是字面量）：',
      '',
      '````md',
      '<!-- workspace-annotation: literal-in-fence -->',
      '示例原文。',
      '',
      '```workspace-annotations',
      'version: 1',
      'annotations:',
      '  - key: literal-in-fence',
      '    message: 示例正文',
      '    anchorText: 示例原文。',
      '    kind: debug',
      '    severity: suggestion',
      '    placement: auto',
      '    solutions: []',
      '    selectedSolutionId: null',
      '```',
      '',
      '````',
      '',
      '行内示例 `<!-- workspace-annotation: literal-inline -->` 也是字面量。',
      '',
      '<!-- workspace-annotation: real-key -->',
      anchor,
      '',
      '```workspace-annotations',
      'version: 1',
      'annotations:',
      '  - key: real-key',
      '    message: 真实正文',
      '    anchorText: ' + anchor,
      '    kind: debug',
      '    severity: suggestion',
      '    placement: auto',
      '    solutions: []',
      '    selectedSolutionId: null',
      '```',
      '',
      '```controlled-flow',
      'project: Test Project',
      '',
      'declare environment TestEnv',
      '',
      'import bridge App [[bridge/_TestBridge.md]]',
      '',
      'stage_marker_PROJECT',
      '```',
      '',
    ].join('\n'),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotationDiagnostics, []);
  assert.equal(sourceAnnotations.length, 1, '只有 active marker 解析为批注');
  const a = sourceAnnotations[0];
  assert.equal(a.key, 'real-key');
  const raw = fs.readFileSync(path.join(dir, '__Project.md'));
  assert.equal(raw.subarray(a.markerRange.startByte, a.markerRange.endByte).toString('utf8'), '<!-- workspace-annotation: real-key -->');
  assert.equal(raw.subarray(a.anchorRange.startByte, a.anchorRange.endByte).toString('utf8'), anchor);
  assert.equal(a.anchorText, anchor);
});

test('负例：prose 行内嵌 HTML 注释 marker 是字面量；独立成行 marker 才 active 且字节区间精确', (t) => {
  const anchor = '独立 marker 的原文 🎯。';
  const dir = fixture(t, {
    '__Project.md': [
      '# Test Project',
      '',
      'text <!-- workspace-annotation: literal-prose --> more text',
      '',
      '  <!-- workspace-annotation: active-indented -->  ',
      anchor,
      '',
      '```workspace-annotations',
      'version: 1',
      'annotations:',
      '  - key: active-indented',
      '    message: 真实正文',
      '    anchorText: ' + anchor,
      '    kind: debug',
      '    severity: suggestion',
      '    placement: auto',
      '    solutions: []',
      '    selectedSolutionId: null',
      '```',
      '',
      '```controlled-flow',
      'project: Test Project',
      '',
      'declare environment TestEnv',
      '',
      'import bridge App [[bridge/_TestBridge.md]]',
      '',
      'stage_marker_PROJECT',
      '```',
      '',
    ].join('\n'),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  // prose 内嵌 marker 不参与解析：不产生配对诊断；只有独立成行（含缩进）的 marker 是 active。
  assert.deepEqual(sourceAnnotationDiagnostics, []);
  assert.equal(sourceAnnotations.length, 1);
  const a = sourceAnnotations[0];
  assert.equal(a.key, 'active-indented');
  const raw = fs.readFileSync(path.join(dir, '__Project.md'));
  // markerRange 指向注释本体精确字节，不含行首缩进与行尾空白。
  assert.equal(raw.subarray(a.markerRange.startByte, a.markerRange.endByte).toString('utf8'), '<!-- workspace-annotation: active-indented -->');
  assert.equal(raw.subarray(a.anchorRange.startByte, a.anchorRange.endByte).toString('utf8'), anchor);
  assert.equal(a.anchorText, anchor);
});

test('负例：fenced 示例外真实 marker 缺 record 仍诊断；fenced 示例本身不产生诊断', (t) => {
  const dir = fixture(t, {
    '__Project.md': [
      '# Test Project',
      '',
      '````md',
      '<!-- workspace-annotation: literal-only -->',
      '示例原文。',
      '````',
      '',
      '<!-- workspace-annotation: real-orphan -->',
      '真实原文行。',
      '',
      '```controlled-flow',
      'project: Test Project',
      '',
      'declare environment TestEnv',
      '',
      'import bridge App [[bridge/_TestBridge.md]]',
      '',
      'stage_marker_PROJECT',
      '```',
      '',
    ].join('\n'),
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(dir);
  assert.deepEqual(sourceAnnotations, []);
  assert.deepEqual(sourceAnnotationDiagnostics, [
    '__Project.md：marker 缺少同文件 YAML record 配对：real-orphan',
  ]);
});

test('stripAnnotationFences 只移除 workspace-annotations fence，保留其他围栏', () => {
  const input = [
    '# 标题',
    '',
    '```pseudo',
    '$ 步骤',
    '```',
    '',
    '```workspace-annotations',
    'version: 1',
    'annotations: []',
    '```',
    '',
    '正文',
  ].join('\n');
  const out = stripAnnotationFences(input);
  assert.ok(out.includes('```pseudo'));
  assert.ok(!out.includes('workspace-annotations'));
  assert.ok(out.includes('正文'));
});
