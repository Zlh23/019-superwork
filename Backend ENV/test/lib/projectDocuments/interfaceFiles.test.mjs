import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const { readProject } = require('../../../src/ProjectDocuments/readProject.cjs');

function fixture(t, domains) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'interfaces-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const docs = path.join(dir, '.Alpha_Workspace');
  fs.mkdirSync(docs, { recursive: true });
  const projectJson = {
    schemaVersion: 4,
    name: "Demo",
    summaryMarkdown: "Demo",
    sourceOwnership: {},
    environments: [{
      name: "Backend ENV",
      overview: { dependencies: "", communication: "", startup: "" },
      domains: domains || []
    }]
  };
  fs.writeFileSync(path.join(docs, 'project.json'), JSON.stringify(projectJson, null, 2));
  return { dir, docs };
}

test('loads interface signatures and markdown from JSON', async (t) => {
  const { docs } = fixture(t, [{
    name: "Example",
    introMarkdown: "",
    aspects: [],
    interfaces: [
      { sig: "read() → {{Data}}", markdown: "# read() → {{Data}}\n\n读取文档并返回结构化数据。" }
    ]
  }]);
  const model = readProject(docs);
  const interfaces = model.environments[0].parts.domains[0].interfaces;
  assert.equal(interfaces.length, 1);
  assert.equal(interfaces[0].sig, "read() → {{Data}}");
  assert.ok(interfaces[0].markdown.includes("读取文档"));
});

test('multiple interfaces are loaded in order from JSON', async (t) => {
  const { docs } = fixture(t, [{
    name: "Example",
    introMarkdown: "",
    aspects: [],
    interfaces: [
      { sig: "write(value) → void", markdown: "write" },
      { sig: "read() → {{Data}}", markdown: "read" }
    ]
  }]);
  const model = readProject(docs);
  const interfaces = model.environments[0].parts.domains[0].interfaces;
  assert.equal(interfaces.length, 2);
  assert.equal(interfaces[0].sig, "write(value) → void");
  assert.equal(interfaces[1].sig, "read() → {{Data}}");
});

test('empty interfaces array returns empty', async (t) => {
  const { docs } = fixture(t, [{
    name: "Example",
    introMarkdown: "",
    aspects: [],
    interfaces: []
  }]);
  const model = readProject(docs);
  assert.deepEqual(model.environments[0].parts.domains[0].interfaces, []);
});
