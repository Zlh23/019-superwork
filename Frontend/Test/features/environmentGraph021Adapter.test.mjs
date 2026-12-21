import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const projectGraphViewUrl = new URL('../../src/ProjectExplorer/components/ProjectGraphView.tsx', import.meta.url);
const environmentCanvasUrl = new URL('../../src/ProjectExplorer/components/EnvironmentGraphSpaceCanvas.tsx', import.meta.url);
const projectCanvasUrl = new URL('../../src/ProjectExplorer/components/ProjectGraphSpaceCanvas.tsx', import.meta.url);
const persistentCanvasUrl = new URL('../../src/ProjectExplorer/components/PersistentFreePortGraphCanvas.tsx', import.meta.url);

test('019 Project and Environment diagrams use 021 GPU Algorithm B with persisted snapshots', async () => {
  const [projectGraphView, environmentCanvas, projectCanvas, persistentCanvas] = await Promise.all([
    readFile(projectGraphViewUrl, 'utf8'),
    readFile(environmentCanvasUrl, 'utf8'),
    readFile(projectCanvasUrl, 'utf8'),
    readFile(persistentCanvasUrl, 'utf8'),
  ]);

  assert.match(projectGraphView, /lazy\(\(\) => import\("\.\/EnvironmentGraphSpaceCanvas"\)/u,
    'the Environment view loads its 021 graph adapter');
  assert.match(projectGraphView, /lazy\(\(\) => import\("\.\/ProjectGraphSpaceCanvas"\)/u,
    'the Project view loads its 021 graph adapter');
  assert.match(projectGraphView, /environmentId \? <div className="project-graph__canvas project-graph__canvas--environment-engine"/u,
    'Environment selection chooses the Environment graph adapter');
  assert.match(projectGraphView, /<ProjectGraphSpaceCanvas projectKey=\{projectKey\} graph=\{graph\}/u,
    'the Project overview chooses the Project graph adapter');
  assert.match(environmentCanvas, /<PersistentFreePortGraphCanvas/u,
    'the Environment adapter uses the shared persistent 021 canvas');
  assert.match(projectCanvas, /<PersistentFreePortGraphCanvas/u,
    'the Project adapter uses the shared persistent 021 canvas');
  assert.match(persistentCanvas, /FreePortGraphCanvas,\s*freePortLayoutCacheKey,\s*freePortLayoutSnapshotKey/u,
    'the persistent adapter renders the 021 component and uses the shared 021 cache identity and graph input key');
  assert.match(persistentCanvas, /from "@021\/frontend-engine-ui"/u,
    'the persistent adapter consumes the shared identity from the 021 public package');
  assert.match(persistentCanvas, /\/api\/project\/layout-cache/u,
    'the adapter reads Backend-owned Algorithm B snapshots and queue status');
  assert.doesNotMatch(persistentCanvas, /method: "POST"|onLayout=\{/u,
    'the browser does not compute or persist graph layouts');
  assert.doesNotMatch(persistentCanvas, /layoutSeedCount|Algorithm A/u,
    'the adapter does not retain Algorithm A cache parameters or status');
  assert.match(projectGraphView, /environmentDeploymentConfigs/u,
    'the Environment context receives its own deployment configuration list');
  assert.match(projectGraphView, /部署配置/u,
    'the Environment context presents deployment configurations separately from graph communication dependencies');
  assert.match(projectGraphView, /config\.platform.*config\.architecture/su,
    'each configuration presents its platform and architecture');
});
