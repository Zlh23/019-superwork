import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const projectGraphViewUrl = new URL('../../src/ProjectExplorer/components/ProjectGraphView.tsx', import.meta.url);
const environmentCanvasUrl = new URL('../../src/ProjectExplorer/components/EnvironmentGraphSpaceCanvas.tsx', import.meta.url);
const graphCanvasUrl = new URL('../../vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/GraphCanvas.tsx', import.meta.url);
const layoutClientUrl = new URL('../../vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/graphLayoutClient.ts', import.meta.url);

test('019 Environment rendering uses 021 GraphCanvas and keeps the Project graph renderer separate', async () => {
  const [projectGraphView, environmentCanvas, graphCanvas, layoutClient] = await Promise.all([
    readFile(projectGraphViewUrl, 'utf8'),
    readFile(environmentCanvasUrl, 'utf8'),
    readFile(graphCanvasUrl, 'utf8'),
    readFile(layoutClientUrl, 'utf8'),
  ]);

  assert.match(projectGraphView, /lazy\(\(\) => import\("\.\/EnvironmentGraphSpaceCanvas"\)/u,
    'the Environment view loads the dedicated 021-backed canvas');
  assert.match(projectGraphView, /environmentId \? <div ref=\{canvasRef\} className="project-graph__canvas project-graph__canvas--environment-engine"/u,
    'only Environment rendering switches to the 021-backed canvas');
  assert.match(projectGraphView, /return <ProjectDiagram graph=\{graph\} markerId=\{markerId\} layout=\{layout\}/u,
    'the Project graph remains on its existing renderer');
  assert.match(environmentCanvas, /import \{ GraphCanvas/u,
    '019 consumes 021 public GraphCanvas component');
  assert.match(environmentCanvas, /<GraphCanvas \{\.\.\.canvasProps\}\/>/u,
    'the Environment canvas delegates graph presentation and layout to 021');
  assert.match(environmentCanvas, /<DomainContents/u,
    '019 Domain title, color, and content rendering are retained');
  assert.match(environmentCanvas, /<InterfaceContents/u,
    '019 Interface cards remain visible inside Domain and peer Environment frames');
  assert.match(graphCanvas, /createGraphLayoutClient/u,
    '021 GraphCanvas delegates layout to its worker client');
  assert.match(layoutClient, /new Worker\(new URL\("\.\/graphLayout\.worker\.ts"/u,
    '021 computes layouts in a dedicated Worker');
});
