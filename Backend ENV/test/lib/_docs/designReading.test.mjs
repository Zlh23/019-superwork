import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const { readProject } = require('../../../src/ProjectDocuments/readProject.cjs');

function fixture(t, domains) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'design-reading-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const docs = path.join(dir, '_docs');
  fs.mkdirSync(docs, { recursive: true });
  const projectJson = {
    schemaVersion: 1,
    name: "Demo",
    summaryMarkdown: "Demo",
    sourceOwnership: {},
    environments: [{
      name: "Backend ENV",
      introMarkdown: "",
      domains: domains
    }]
  };
  fs.writeFileSync(path.join(docs, 'project.json'), JSON.stringify(projectJson, null, 2));
  return { dir, docs };
}

test('Aspect reading maps feature groups and features directly from JSON', async (t) => {
  const { docs } = fixture(t, [{
    name: "Workspace",
    introMarkdown: "",
    aspects: [{
      id: "selection.md",
      title: "Workspace selection",
      featureGroups: [
        { title: "Selection", features: ["Users can select a workspace", "The selection persists"] },
        { title: "Interface reading", features: ["Users can open an interface README"] }
      ],
      implementedInterfaces: []
    }],
    interfaces: []
  }]);
  const model = readProject(docs);
  const aspect = model.environments[0].parts.domains[0].documents[0];
  assert.deepEqual(aspect.reading, {
    featureGroups: [
      { title: "Selection", features: ["Users can select a workspace", "The selection persists"] },
      { title: "Interface reading", features: ["Users can open an interface README"] }
    ]
  });
});

test('empty feature groups are returned as-is', async (t) => {
  const { docs } = fixture(t, [{
    name: "Workspace",
    introMarkdown: "",
    aspects: [{
      id: "empty.md",
      title: "Empty",
      featureGroups: [],
      implementedInterfaces: []
    }],
    interfaces: []
  }]);
  const model = readProject(docs);
  const aspect = model.environments[0].parts.domains[0].documents[0];
  assert.deepEqual(aspect.reading, { featureGroups: [] });
});

test('interface markdown is stored separately from aspect feature groups', async (t) => {
  const { docs } = fixture(t, [{
    name: "Workspace",
    introMarkdown: "",
    aspects: [{
      id: "one.md",
      title: "One",
      featureGroups: [{ title: "Group", features: ["Feature one"] }],
      implementedInterfaces: ["read()"]
    }],
    interfaces: [{ sig: "read()", markdown: "# read()\nLoads data." }]
  }]);
  const model = readProject(docs);
  const domain = model.environments[0].parts.domains[0];
  const aspect = domain.documents[0];
  const iface = domain.interfaces[0];
  assert.equal(aspect.reading.featureGroups.length, 1);
  assert.equal(iface.markdown, "# read()\nLoads data.");
});
