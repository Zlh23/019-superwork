import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const { readProject } = require('../../../src/ProjectDocuments/readProject.cjs');

function fixture(t, features) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'interfaces-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const docs = path.join(dir, '.Alpha_Workspace');
  fs.mkdirSync(docs, { recursive: true });
  const projectJson = {
    schemaVersion: 6,
    name: "Example",
    summaryMarkdown: "Example",
    sourceOwnership: {},
    environments: [{
      name: "Backend ENV",
      overview: { dependencies: "", communication: "", startup: "" },
      domains: [{
        name: "Example", introMarkdown: "", aspects: [{
          aspect: "Reading", featureGroups: features.length ? [{ title: "Interface", features }] : [],
        }],
      }],
    }],
  };
  fs.writeFileSync(path.join(docs, 'project.json'), JSON.stringify(projectJson, null, 2));
  return { docs };
}

test('Interface signatures and full Markdown use the fixed Interface Feature Group', (t) => {
  const { docs } = fixture(t, [{
    summary: "read() → {{Data}}",
    descriptionMarkdown: "# read() → {{Data}}\n\n读取文档。\n\n**Input:** 无。\n\n**Output:** Data。",
  }]);
  const aspect = readProject(docs).environments[0].parts.domains[0].documents[0];
  const interfaces = aspect.reading.featureGroups.find((group) => group.title === "Interface").features;
  assert.equal(interfaces.length, 1);
  assert.equal(interfaces[0].summary, "read() → {{Data}}");
  assert.ok(interfaces[0].descriptionMarkdown.includes("**Output:** Data"));
  assert.equal(interfaces[0].isFuture, false);
});

test('multiple Interface Features retain their declared order and implementation locations', (t) => {
  const { docs } = fixture(t, [
    { summary: "write(value) → void", descriptionMarkdown: "write", implementation: { path: "Backend ENV/src/Example/write.ts", line: 3 } },
    { summary: "read() → {{Data}}", descriptionMarkdown: "read", implementation: null },
  ]);
  const interfaces = readProject(docs).environments[0].parts.domains[0].documents[0].reading.featureGroups[0].features;
  assert.deepEqual(interfaces.map((feature) => feature.summary), ["write(value) → void", "read() → {{Data}}"]);
  assert.deepEqual(interfaces[0].implementation, { path: "Backend ENV/src/Example/write.ts", line: 3 });
  assert.equal(interfaces[1].implementation, null);
});

test('an Aspect without interfaces does not require a synthetic Interface Feature Group', (t) => {
  const { docs } = fixture(t, []);
  const aspect = readProject(docs).environments[0].parts.domains[0].documents[0];
  assert.deepEqual(aspect.reading.featureGroups, []);
});
