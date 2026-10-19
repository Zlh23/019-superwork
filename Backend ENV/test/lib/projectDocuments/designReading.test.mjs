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
      aspect: "Workspace selection",
      featureGroups: [
        { title: "Selection", features: [
          { summary: "Users can select a workspace", descriptionMarkdown: "The selected workspace is loaded.", isFuture: false },
          { summary: "The selection persists", descriptionMarkdown: "The workspace remains selected after a reload.", isFuture: false }
        ] },
        { title: "Interface reading", features: [
          { summary: "Users can open an interface README", descriptionMarkdown: "The full README is rendered as Markdown.", isFuture: false }
        ] }
      ],
      implementedInterfaces: []
    }],
    interfaces: []
  }]);
  const model = readProject(docs);
  const aspect = model.environments[0].parts.domains[0].documents[0];
  assert.deepEqual(aspect.reading, {
    featureGroups: [
      { title: "Selection", features: [
        { summary: "Users can select a workspace", descriptionMarkdown: "The selected workspace is loaded.", isFuture: false },
        { summary: "The selection persists", descriptionMarkdown: "The workspace remains selected after a reload.", isFuture: false }
      ] },
      { title: "Interface reading", features: [
        { summary: "Users can open an interface README", descriptionMarkdown: "The full README is rendered as Markdown.", isFuture: false }
      ] }
    ]
  });
});

test('empty feature groups are returned as-is', async (t) => {
  const { docs } = fixture(t, [{
    name: "Workspace",
    introMarkdown: "",
    aspects: [{
      aspect: "Empty",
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
      aspect: "One",
      featureGroups: [{ title: "Group", features: [{ summary: "Feature one", descriptionMarkdown: "Details for feature one." }] }],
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
  assert.equal(iface.implementation, null);
});
